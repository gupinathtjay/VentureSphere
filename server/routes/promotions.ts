import crypto from 'crypto';
import { Router, type Response } from 'express';
import Stripe from 'stripe';
import { z } from 'zod';
import {
  PROMOTION_PACKAGES,
  getPromotionPackageById,
  isFeaturedProductCurrentlyActive,
} from '../../shared/promotions.ts';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../../shared/types.ts';
import { getAdminFirestore, getFirebaseAppletConfig } from '../config/firebaseAdmin.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { checkoutLimiter } from '../middleware/rateLimit.ts';
import { readAuthoritativeProduct } from '../services/firestorePublicReader.ts';
import {
  getBdtToUsdRate,
  getNormalizedStripeSecretKey,
  getStripeSecretKeyStatus,
  poishaToUsdCents,
} from '../services/payment/StripeGateway.ts';

const router = Router();

const PROMO_SIGNING_SECRET =
  process.env.PROMO_PAYMENT_SIGNING_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');

const MAX_IN_MEMORY_RECORDS = 1000;
const TEST_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface TestCheckoutSession {
  sessionId: string;
  requestId: string;
  productId: string;
  sellerId: string;
  packageId: string;
  amountPoisha: number;
  currency: 'BDT';
  signature: string;
  createdAt: number;
  expiresAt: number;
  verified: boolean;
}

interface VerifiedPromotionReceipt {
  requestId: string;
  sellerId: string;
  productId: string;
  packageId: string;
  amountPoisha: number;
  currency: 'BDT';
  sessionId: string;
  transactionId: string;
  provider: 'stripe' | 'test_sandbox';
  isTestPayment: boolean;
  verifiedAt: string;
  proof: string;
}

const testCheckoutSessions = new Map<string, TestCheckoutSession>();
const verifiedReceiptsBySession = new Map<string, VerifiedPromotionReceipt>();
const verifiedReceiptsByRequest = new Map<string, VerifiedPromotionReceipt>();

function pruneMapIfNeeded<K, V>(map: Map<K, V>): void {
  if (map.size <= MAX_IN_MEMORY_RECORDS) return;
  const excess = map.size - MAX_IN_MEMORY_RECORDS;
  let removed = 0;
  for (const key of map.keys()) {
    map.delete(key);
    removed += 1;
    if (removed >= excess) break;
  }
}

function signPayload(payload: string): string {
  return crypto.createHmac('sha256', PROMO_SIGNING_SECRET).update(payload).digest('hex');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

function resolveBaseUrl(req: AuthenticatedRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}`;
}

interface FirestoreRestValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
}

function decodeRestValue(val?: FirestoreRestValue): string | number | boolean | undefined {
  if (!val) return undefined;
  if (typeof val.stringValue === 'string') return val.stringValue;
  if (typeof val.integerValue === 'string') return Number(val.integerValue);
  if (typeof val.doubleValue === 'number') return val.doubleValue;
  if (typeof val.booleanValue === 'boolean') return val.booleanValue;
  if (typeof val.timestampValue === 'string') return val.timestampValue;
  return undefined;
}

async function fetchDocRest(
  collectionPath: string,
  docId: string,
  idToken?: string,
): Promise<Record<string, FirestoreRestValue> | null> {
  const config = getFirebaseAppletConfig();
  if (!config) return null;
  const databaseId = config.firestoreDatabaseId || '(default)';
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${collectionPath}/${encodeURIComponent(docId)}`;
  const headers: Record<string, string> = {};
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  const res = await fetch(endpoint, { headers, signal: AbortSignal.timeout(6000) });
  if (res.status === 404) return null;
  if (res.status === 403) return null;
  if (!res.ok) {
    throw new Error(`Firestore REST error (${res.status}) for ${collectionPath}/${docId}`);
  }
  const body = (await res.json()) as { fields?: Record<string, FirestoreRestValue> };
  return body.fields ?? null;
}

async function listFeaturedProductsPublic(): Promise<Array<Record<string, unknown>>> {
  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      const snap = await adminDb.collection('featuredProducts').limit(100).get();
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      return rows
        .filter((row) =>
          isFeaturedProductCurrentlyActive({
            isActive: Boolean((row as Record<string, unknown>).isActive),
            promotionStart: (row as Record<string, unknown>).promotionStart,
            promotionEnd: (row as Record<string, unknown>).promotionEnd,
          }),
        )
        .sort(
          (a, b) =>
            Number((a as Record<string, unknown>).displayOrder ?? 9999) -
            Number((b as Record<string, unknown>).displayOrder ?? 9999),
        );
    } catch {
      // Fallback to public REST API on Starter Tier projects
    }
  }

  const config = getFirebaseAppletConfig();
  if (!config) return [];
  const databaseId = config.firestoreDatabaseId || '(default)';
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'featuredProducts' }],
        limit: 100,
      },
    }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return [];
  const rows = (await res.json()) as Array<{
    document?: { name?: string; fields?: Record<string, FirestoreRestValue> };
  }>;
  const docs = rows.map((r) => r.document).filter((d): d is NonNullable<typeof d> => Boolean(d));

  return docs
    .map((doc) => {
      const f = doc.fields || {};
      const id = String(decodeRestValue(f.id) || (doc.name ? doc.name.split('/').pop() : '') || '');
      return {
        id,
        productId: String(decodeRestValue(f.productId) || ''),
        sellerId: String(decodeRestValue(f.sellerId) || ''),
        sellerName: String(decodeRestValue(f.sellerName) || ''),
        adminId: String(decodeRestValue(f.adminId) || ''),
        requestId: decodeRestValue(f.requestId) ? String(decodeRestValue(f.requestId)) : undefined,
        productName: String(decodeRestValue(f.productName) || ''),
        productDescription: String(decodeRestValue(f.productDescription) || ''),
        productCategory: String(decodeRestValue(f.productCategory) || ''),
        productPrice: Number(decodeRestValue(f.productPrice) || 0),
        productCurrency: String(decodeRestValue(f.productCurrency) || 'BDT'),
        productImage: String(decodeRestValue(f.productImage) || ''),
        productRating:
          decodeRestValue(f.productRating) !== undefined
            ? Number(decodeRestValue(f.productRating))
            : undefined,
        displayOrder: Number(decodeRestValue(f.displayOrder) || 0),
        promotionStart: decodeRestValue(f.promotionStart) || null,
        promotionEnd: decodeRestValue(f.promotionEnd) || null,
        isActive: Boolean(decodeRestValue(f.isActive)),
        viewCount: Number(decodeRestValue(f.viewCount) || 0),
        clickCount: Number(decodeRestValue(f.clickCount) || 0),
        createdAt: decodeRestValue(f.createdAt) || null,
        updatedAt: decodeRestValue(f.updatedAt) || null,
      };
    })
    .filter((row) =>
      isFeaturedProductCurrentlyActive({
        isActive: row.isActive,
        promotionStart: row.promotionStart,
        promotionEnd: row.promotionEnd,
      }),
    )
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

async function isCallerAdmin(req: AuthenticatedRequest): Promise<boolean> {
  const user = req.authUser;
  if (!user) return false;
  if (user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return true;
  }
  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      const snap = await adminDb.collection('admins').doc(user.uid).get();
      if (snap.exists) return true;
    } catch {
      // Fallback to REST API
    }
  }
  try {
    const doc = await fetchDocRest('admins', user.uid, req.idToken);
    return doc !== null;
  } catch {
    return false;
  }
}

async function verifyStripePromotionSession(sessionId: string): Promise<{
  paid: boolean;
  session?: Stripe.Checkout.Session;
  error?: string;
}> {
  const keyStatus = getStripeSecretKeyStatus();
  if (!keyStatus.valid) {
    return { paid: false, error: 'Stripe secret key is not configured on the server.' };
  }
  const stripe = new Stripe(getNormalizedStripeSecretKey());
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  return {
    paid: session.payment_status === 'paid',
    session,
  };
}

function storeVerifiedReceipt(receipt: VerifiedPromotionReceipt): void {
  verifiedReceiptsBySession.set(receipt.sessionId, receipt);
  verifiedReceiptsByRequest.set(receipt.requestId, receipt);
  pruneMapIfNeeded(verifiedReceiptsBySession);
  pruneMapIfNeeded(verifiedReceiptsByRequest);
}

const createCheckoutSchema = z.object({
  requestId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  productId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  packageId: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/),
});

const verifyPaymentSchema = z.object({
  requestId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  sessionId: z.string().min(1).max(200),
  provider: z.enum(['stripe', 'test_sandbox']),
  challengeSignature: z.string().max(128).optional(),
  confirmTestPayment: z.boolean().optional(),
});

const checkReceiptSchema = z.object({
  requestId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  sessionId: z.string().max(200).optional(),
  transactionId: z.string().max(200).optional(),
});

const adminApproveSchema = z.object({
  requestId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  paymentStatus: z.enum(['pending', 'payment_verification', 'verified', 'failed', 'cancelled', 'refunded']).optional(),
  sessionId: z.string().max(200).optional(),
});

// Public: authoritative promotion package catalog (BDT poisha)
router.get('/packages', (_req, res: Response) => {
  res.json({ packages: PROMOTION_PACKAGES });
});

// Public: active & non-expired admin-curated featured products
router.get('/featured', async (_req, res: Response) => {
  try {
    const items = await listFeaturedProductsPublic();
    res.json({ featuredProducts: items });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to load featured products.',
    });
  }
});

// Seller: initiate paid promotion checkout (real Stripe Checkout OR server-signed HMAC test session)
router.post('/create-checkout', checkoutLimiter, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = createCheckoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid promotion checkout request.', details: parsed.error.flatten() });
    return;
  }

  const { requestId, productId, packageId } = parsed.data;
  const authUser = req.authUser!;
  const pkg = getPromotionPackageById(packageId);
  if (!pkg) {
    res.status(400).json({ error: 'Unknown promotion package selected.' });
    return;
  }

  try {
    const product = await readAuthoritativeProduct(productId, req.idToken);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const callerIsAdmin = await isCallerAdmin(req);
    if (product.sellerId !== authUser.uid && !callerIsAdmin) {
      res.status(403).json({ error: 'You can only request promotion for your own products.' });
      return;
    }

    const stripeStatus = getStripeSecretKeyStatus();
    if (stripeStatus.valid) {
      const stripe = new Stripe(getNormalizedStripeSecretKey());
      const baseUrl = resolveBaseUrl(req);
      const successUrl = `${baseUrl}/dashboard/seller/promotions?promo_status=success&request_id=${encodeURIComponent(requestId)}&session_id={CHECKOUT_SESSION_ID}`;
      const cancelUrl = `${baseUrl}/dashboard/seller/promotions?promo_status=cancelled&request_id=${encodeURIComponent(requestId)}`;

      const createSession = async (currency: 'bdt' | 'usd') => {
        const rate = getBdtToUsdRate();
        const unitAmount =
          currency === 'bdt'
            ? Math.max(100, Math.round(pkg.amountPoisha))
            : Math.max(50, poishaToUsdCents(pkg.amountPoisha, rate));

        return stripe.checkout.sessions.create(
          {
            mode: 'payment',
            customer_email: authUser.email || undefined,
            line_items: [
              {
                price_data: {
                  currency,
                  product_data: {
                    name: `${pkg.name} — ${product.name}`,
                    description: `${pkg.durationDays}-day Admin-reviewed featured promotion request`,
                  },
                  unit_amount: unitAmount,
                },
                quantity: 1,
              },
            ],
            success_url: successUrl,
            cancel_url: cancelUrl,
            metadata: {
              purpose: 'featured_promotion',
              requestId,
              productId,
              sellerId: authUser.uid,
              packageId: pkg.id,
              amountPoisha: String(pkg.amountPoisha),
              originalCurrency: 'BDT',
            },
          },
          {
            idempotencyKey: `promo_${requestId}_${currency}`,
          },
        );
      };

      try {
        let session: Stripe.Checkout.Session;
        try {
          session = await createSession('bdt');
        } catch (primaryErr) {
          const msg = (primaryErr as { message?: string }).message?.toLowerCase() || '';
          const param = (primaryErr as { param?: string }).param || '';
          if (param.includes('currency') || msg.includes('currency')) {
            session = await createSession('usd');
          } else {
            throw primaryErr;
          }
        }

        res.json({
          mode: 'stripe',
          isTestPayment: stripeStatus.mode === 'test',
          provider: 'stripe',
          sessionId: session.id,
          checkoutUrl: session.url ?? undefined,
          package: pkg,
          message: 'Stripe Checkout session created. Complete payment to submit your request for Admin verification.',
        });
        return;
      } catch (stripeErr) {
        res.status(502).json({
          error:
            stripeErr instanceof Error
              ? `Stripe checkout failed: ${stripeErr.message}`
              : 'Unable to create Stripe promotion checkout session.',
        });
        return;
      }
    }

    // Honest server-signed HMAC-SHA256 test checkout session when Stripe isn't configured
    const sessionId = `promo_test_${crypto.randomBytes(12).toString('hex')}`;
    const now = Date.now();
    const expiresAt = now + TEST_SESSION_TTL_MS;
    const signaturePayload = `${sessionId}|${requestId}|${productId}|${authUser.uid}|${pkg.id}|${pkg.amountPoisha}|${expiresAt}`;
    const signature = signPayload(signaturePayload);

    testCheckoutSessions.set(sessionId, {
      sessionId,
      requestId,
      productId,
      sellerId: authUser.uid,
      packageId: pkg.id,
      amountPoisha: pkg.amountPoisha,
      currency: 'BDT',
      signature,
      createdAt: now,
      expiresAt,
      verified: false,
    });
    pruneMapIfNeeded(testCheckoutSessions);

    res.json({
      mode: 'test_sandbox',
      isTestPayment: true,
      provider: 'test_sandbox',
      sessionId,
      challengeSignature: signature,
      expiresAt: new Date(expiresAt).toISOString(),
      package: pkg,
      message:
        'Stripe is not active in this environment. Server-signed Test Payment checkout session issued for promotion verification.',
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to start promotion checkout.',
    });
  }
});

// Seller: verify Stripe payment OR server-signed HMAC test payment confirmation
router.post('/verify-payment', checkoutLimiter, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = verifyPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid promotion payment verification payload.' });
    return;
  }

  const { requestId, sessionId, provider, challengeSignature, confirmTestPayment } = parsed.data;
  const authUser = req.authUser!;

  try {
    if (provider === 'stripe') {
      const check = await verifyStripePromotionSession(sessionId);
      if (!check.paid || !check.session) {
        res.status(402).json({
          verified: false,
          error: check.error || 'Stripe session has not been paid yet.',
        });
        return;
      }

      const meta = check.session.metadata || {};
      if (meta.purpose !== 'featured_promotion' || meta.requestId !== requestId) {
        res.status(400).json({ verified: false, error: 'Stripe session metadata does not match this promotion request.' });
        return;
      }
      if (meta.sellerId !== authUser.uid && !(await isCallerAdmin(req))) {
        res.status(403).json({ verified: false, error: 'Unauthorized promotion session.' });
        return;
      }

      const amountPoisha = Number(meta.amountPoisha || 0);
      const transactionId =
        typeof check.session.payment_intent === 'string'
          ? check.session.payment_intent
          : check.session.id;
      const isTestPayment = !check.session.livemode;
      const verifiedAt = new Date().toISOString();
      const proof = signPayload(`verified|${requestId}|${transactionId}|${amountPoisha}|stripe`);

      const receipt: VerifiedPromotionReceipt = {
        requestId,
        sellerId: meta.sellerId || authUser.uid,
        productId: meta.productId || '',
        packageId: meta.packageId || '',
        amountPoisha,
        currency: 'BDT',
        sessionId: check.session.id,
        transactionId,
        provider: 'stripe',
        isTestPayment,
        verifiedAt,
        proof,
      };
      storeVerifiedReceipt(receipt);

      let firestoreUpdated = false;
      const adminDb = getAdminFirestore();
      if (adminDb) {
        try {
          await adminDb.collection('promotionRequests').doc(requestId).update({
            paymentStatus: 'verified',
            approvalStatus: 'pending_admin_approval',
            transactionId,
            paymentSessionId: check.session.id,
            paymentProvider: 'stripe',
            isTestPayment,
            paidAt: new Date(),
            updatedAt: new Date(),
          });
          firestoreUpdated = true;
        } catch {
          // Starter Tier fallback: client updates request to payment_verification and Admin confirms
        }
      }

      res.json({
        verified: true,
        isTestPayment,
        provider: 'stripe',
        sessionId: check.session.id,
        transactionId,
        amountPoisha,
        verificationProof: proof,
        verifiedAt,
        firestoreUpdated,
      });
      return;
    }

    // Server-signed HMAC test payment verification
    if (confirmTestPayment !== true || !challengeSignature) {
      res.status(400).json({
        verified: false,
        error: 'Explicit test payment confirmation and server challenge signature are required.',
      });
      return;
    }

    const session = testCheckoutSessions.get(sessionId);
    if (!session) {
      res.status(404).json({
        verified: false,
        error: 'Test checkout session not found or expired. Please restart checkout.',
      });
      return;
    }
    if (Date.now() > session.expiresAt) {
      testCheckoutSessions.delete(sessionId);
      res.status(410).json({ verified: false, error: 'Test checkout session expired. Please restart checkout.' });
      return;
    }
    if (session.requestId !== requestId || session.sellerId !== authUser.uid) {
      res.status(403).json({ verified: false, error: 'Test checkout session does not belong to this request.' });
      return;
    }

    const expectedPayload = `${session.sessionId}|${session.requestId}|${session.productId}|${session.sellerId}|${session.packageId}|${session.amountPoisha}|${session.expiresAt}`;
    const expectedSig = signPayload(expectedPayload);
    if (!timingSafeEqualHex(challengeSignature, expectedSig) || !timingSafeEqualHex(session.signature, expectedSig)) {
      res.status(403).json({ verified: false, error: 'Invalid server payment challenge signature.' });
      return;
    }

    session.verified = true;
    const transactionId = `txn_test_${crypto.createHash('sha256').update(`${session.sessionId}:${session.requestId}`).digest('hex').slice(0, 16)}`;
    const verifiedAt = new Date().toISOString();
    const proof = signPayload(`verified|${requestId}|${transactionId}|${session.amountPoisha}|test_sandbox`);

    const receipt: VerifiedPromotionReceipt = {
      requestId,
      sellerId: session.sellerId,
      productId: session.productId,
      packageId: session.packageId,
      amountPoisha: session.amountPoisha,
      currency: 'BDT',
      sessionId: session.sessionId,
      transactionId,
      provider: 'test_sandbox',
      isTestPayment: true,
      verifiedAt,
      proof,
    };
    storeVerifiedReceipt(receipt);

    let firestoreUpdated = false;
    const adminDb = getAdminFirestore();
    if (adminDb) {
      try {
        await adminDb.collection('promotionRequests').doc(requestId).update({
          paymentStatus: 'verified',
          approvalStatus: 'pending_admin_approval',
          transactionId,
          paymentSessionId: session.sessionId,
          paymentProvider: 'test_sandbox',
          isTestPayment: true,
          paidAt: new Date(),
          updatedAt: new Date(),
        });
        firestoreUpdated = true;
      } catch {
        // Starter Tier fallback: client records payment_verification; Admin verifies receipt and confirms
      }
    }

    res.json({
      verified: true,
      isTestPayment: true,
      provider: 'test_sandbox',
      sessionId: session.sessionId,
      transactionId,
      amountPoisha: session.amountPoisha,
      verificationProof: proof,
      verifiedAt,
      firestoreUpdated,
    });
  } catch (err) {
    res.status(500).json({
      verified: false,
      error: err instanceof Error ? err.message : 'Unable to verify promotion payment.',
    });
  }
});

// Admin-only: verify whether a promotion request has a genuine server/Stripe payment receipt
router.post('/check-receipt', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (!(await isCallerAdmin(req))) {
    res.status(403).json({ error: 'Admin permission required to inspect promotion payment receipts.' });
    return;
  }

  const parsed = checkReceiptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid receipt check payload.' });
    return;
  }

  const { requestId, sessionId, transactionId } = parsed.data;
  const cached =
    (sessionId ? verifiedReceiptsBySession.get(sessionId) : undefined) ||
    verifiedReceiptsByRequest.get(requestId);

  if (cached) {
    res.json({
      found: true,
      verified: true,
      source: cached.provider === 'stripe' ? 'stripe_verified' : 'hmac_test_verified',
      receipt: cached,
      note: cached.isTestPayment
        ? 'Verified against server-issued HMAC-SHA256 test payment receipt.'
        : 'Verified against Stripe paid Checkout session.',
    });
    return;
  }

  if (sessionId && sessionId.startsWith('cs_')) {
    try {
      const check = await verifyStripePromotionSession(sessionId);
      if (check.paid && check.session && check.session.metadata?.requestId === requestId) {
        const meta = check.session.metadata || {};
        const txnId =
          typeof check.session.payment_intent === 'string'
            ? check.session.payment_intent
            : check.session.id;
        const receipt: VerifiedPromotionReceipt = {
          requestId,
          sellerId: meta.sellerId || '',
          productId: meta.productId || '',
          packageId: meta.packageId || '',
          amountPoisha: Number(meta.amountPoisha || 0),
          currency: 'BDT',
          sessionId: check.session.id,
          transactionId: txnId,
          provider: 'stripe',
          isTestPayment: !check.session.livemode,
          verifiedAt: new Date().toISOString(),
          proof: signPayload(`verified|${requestId}|${txnId}|${meta.amountPoisha || 0}|stripe`),
        };
        storeVerifiedReceipt(receipt);
        res.json({
          found: true,
          verified: true,
          source: 'stripe_live_check',
          receipt,
          note: 'Directly verified as paid via Stripe API.',
        });
        return;
      }
    } catch {
      // Fall through to not found response
    }
  }

  res.json({
    found: false,
    verified: false,
    source: 'none',
    transactionId: transactionId || null,
    note:
      'No in-memory receipt found for this session (e.g., server restarted since payment). Review the transaction reference manually before confirming.',
  });
});

// Admin-only: server-side approval guard (strictly blocks unpaid promotion requests)
router.post('/admin/approve', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (!(await isCallerAdmin(req))) {
    res.status(403).json({ error: 'Only Admin users can approve Featured Product promotions.' });
    return;
  }

  const parsed = adminApproveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid admin approval request.' });
    return;
  }

  const { requestId, sessionId } = parsed.data;
  try {
    let requestPaymentStatus = parsed.data.paymentStatus;
    const reqFields = await fetchDocRest('promotionRequests', requestId, req.idToken);
    if (reqFields) {
      requestPaymentStatus = String(decodeRestValue(reqFields.paymentStatus) || '') as typeof requestPaymentStatus;
    }

    const receipt =
      (sessionId ? verifiedReceiptsBySession.get(sessionId) : undefined) ||
      verifiedReceiptsByRequest.get(requestId);

    if (requestPaymentStatus !== 'verified' && !receipt) {
      res.status(400).json({
        approved: false,
        error: 'Unpaid promotion requests cannot be approved. Verify payment first.',
      });
      return;
    }

    let firestoreUpdated = false;
    const adminDb = getAdminFirestore();
    if (adminDb && reqFields) {
      try {
        await adminDb.collection('promotionRequests').doc(requestId).update({
          paymentStatus: 'verified',
          approvalStatus: 'approved',
          reviewedBy: req.authUser!.uid,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        });
        firestoreUpdated = true;
      } catch {
        // Starter Tier fallback: client Admin completes write under Firestore rules
      }
    }

    res.json({
      approved: true,
      requestId,
      paymentVerified: true,
      verifiedByReceipt: Boolean(receipt),
      firestoreUpdated,
    });
  } catch (err) {
    res.status(500).json({
      approved: false,
      error: err instanceof Error ? err.message : 'Unable to process admin approval.',
    });
  }
});

export default router;
