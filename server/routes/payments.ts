import { Router, type Response } from 'express';
import { z } from 'zod';
import { requireAdmin, requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { checkoutLimiter } from '../middleware/rateLimit.ts';
import { paymentService } from '../services/payment/PaymentService.ts';

const router = Router();

const itemInputSchema = z.object({
  productId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  quantity: z.number().int().min(1).max(100),
});

const calculateSchema = z.object({
  items: z.array(itemInputSchema).min(1).max(50),
});

const checkoutSchema = z.object({
  orderId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  provider: z.enum(['stripe', 'sslcommerz', 'bkash']).default('stripe'),
  items: z.array(itemInputSchema).min(1).max(50),
  customerName: z.string().trim().min(1).max(120).optional(),
  customerPhone: z.string().trim().max(40).optional(),
  shippingCity: z.string().trim().max(100).optional(),
  shippingAddressLine: z.string().trim().max(200).optional(),
  shippingCountry: z.string().trim().max(100).optional(),
});

const verifySessionSchema = z.object({
  provider: z.enum(['stripe', 'sslcommerz', 'bkash']).default('stripe'),
  sessionId: z.string().min(1).max(200),
  valId: z.string().max(200).optional(),
});

const refundSchema = z.object({
  provider: z.enum(['stripe', 'sslcommerz', 'bkash']).default('stripe'),
  orderId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  transactionId: z.string().min(1).max(200),
  amountPoisha: z.number().int().positive().optional(),
});

function resolveBaseUrl(req: AuthenticatedRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}`;
}

router.get('/providers', (_req, res: Response) => {
  res.json(paymentService.getProviderStatus());
});

router.post('/calculate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = calculateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart items for calculation.', details: parsed.error.flatten() });
    return;
  }

  try {
    const result = await paymentService.calculateAuthoritativeOrder(parsed.data.items, req.idToken);
    res.json(result);
  } catch (err) {
    const status = (err as Error & { statusCode?: number }).statusCode || 400;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Unable to calculate order totals.' });
  }
});

async function handleCreatePayment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid checkout request payload.', details: parsed.error.flatten() });
    return;
  }

  const authUser = req.authUser!;
  const data = parsed.data;

  try {
    const { calculation, checkout } = await paymentService.createPayment({
      orderId: data.orderId,
      customerId: authUser.uid,
      customerName: data.customerName || 'VentureSphere Customer',
      customerEmail: authUser.email || 'customer@venturesphere.local',
      customerPhone: data.customerPhone,
      shippingCity: data.shippingCity,
      shippingAddressLine: data.shippingAddressLine,
      shippingCountry: data.shippingCountry,
      provider: data.provider,
      items: data.items,
      baseUrl: resolveBaseUrl(req),
      idToken: req.idToken,
    });

    res.status(200).json({
      ...checkout,
      calculation,
    });
  } catch (err) {
    const status = (err as Error & { statusCode?: number }).statusCode || 400;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Unable to initiate payment.' });
  }
}

router.post('/create', checkoutLimiter, requireAuth, handleCreatePayment);
router.post('/checkout', checkoutLimiter, requireAuth, handleCreatePayment);

router.post('/verify-session', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = verifySessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment verification payload.' });
    return;
  }

  try {
    const result = await paymentService.verifyPayment({
      provider: parsed.data.provider,
      sessionId: parsed.data.sessionId,
      authUserUid: req.authUser!.uid,
      idToken: req.idToken,
      extra: parsed.data.valId ? { valId: parsed.data.valId } : undefined,
    });
    res.json(result);
  } catch (err) {
    const status = (err as Error & { statusCode?: number }).statusCode || 400;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Unable to verify payment session.' });
  }
});

router.get('/status/:orderId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const orderId = String(req.params.orderId || '');
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(orderId)) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }
  try {
    const statusResult = await paymentService.getPaymentStatus(orderId, req.authUser!.uid, req.idToken);
    if (!statusResult) {
      res.status(404).json({ error: 'Order payment record not found.' });
      return;
    }
    res.json(statusResult);
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 400;
    res.status(code).json({ error: err instanceof Error ? err.message : 'Unable to retrieve payment status.' });
  }
});

router.post('/sslcommerz/callback', async (req: AuthenticatedRequest, res: Response) => {
  const body = (req.body || {}) as Record<string, string>;
  const valId = body.val_id;
  const tranId = body.tran_id;
  if (!valId || !tranId) {
    res.status(400).json({ error: 'Missing val_id or tran_id in SSLCOMMERZ callback.' });
    return;
  }
  try {
    const verified = await paymentService.getGateway('sslcommerz').verifySession(valId, { valId });
    if (!verified.configured) {
      res.status(503).json(verified);
      return;
    }
    if (!verified.orderId || verified.orderId !== tranId) {
      res.status(400).json({ error: 'SSLCOMMERZ callback order mismatch.' });
      return;
    }
    const dbResult = await paymentService.applyVerifiedPaymentToFirestore({
      orderId: verified.orderId,
      customerId: verified.customerId || '',
      sessionId: verified.sessionId,
      transactionId: verified.transactionId,
      provider: 'sslcommerz',
      paymentStatus: verified.paid ? 'successful' : 'failed',
      amountTotalPoisha: verified.amountTotalPoisha,
      currency: verified.currency || 'BDT',
      eventId: `sslc_${valId}`,
      eventType: 'sslcommerz.ipn.validated',
    });
    res.json({ verified, firestoreUpdated: dbResult.applied, note: dbResult.reason });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'SSLCOMMERZ callback verification failed.' });
  }
});

router.post('/refund', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = refundSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid refund payload.' });
    return;
  }
  try {
    const result = await paymentService.refundPayment({
      ...parsed.data,
      adminUid: req.authUser!.uid,
    });
    res.json(result);
  } catch (err) {
    const status = (err as Error & { statusCode?: number }).statusCode || 400;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Refund failed.' });
  }
});

export async function handleStripeWebhook(req: AuthenticatedRequest, res: Response): Promise<void> {
  const signature = req.headers['stripe-signature'];
  if (!signature || typeof signature !== 'string') {
    res.status(400).json({ error: 'Missing stripe-signature header.' });
    return;
  }

  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({ error: 'Webhook endpoint requires raw request body.' });
    return;
  }

  try {
    const outcome = await paymentService.handleWebhook(req.body, signature);
    res.json(outcome);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Webhook signature verification failed.';
    res.status(400).json({ error: message });
  }
}

export default router;
