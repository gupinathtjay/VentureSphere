import { FieldValue } from 'firebase-admin/firestore';
import { calculateCheckoutTotalsPoisha, formatBdtFromPoisha } from '../../../shared/currency.ts';
import type { PaymentProviderType } from '../../../shared/types.ts';
import { getAdminFirestore, getFirebaseAppletConfig } from '../../config/firebaseAdmin.ts';
import {
  readAuthoritativePlatformSettings,
  readAuthoritativeProduct,
} from '../firestorePublicReader.ts';
import { BkashGateway } from './BkashGateway.ts';
import type {
  CheckoutLineItemInput,
  CreateCheckoutResult,
  PaymentGateway,
  RefundPaymentResult,
  VerifiedSessionResult,
} from './PaymentGateway.ts';
import { SSLCommerzGateway } from './SSLCommerzGateway.ts';
import {
  getServerStripePublishableKeyStatus,
  getStripeSecretDiagnostics,
  getStripeSecretKeyStatus,
  StripeGateway,
} from './StripeGateway.ts';

export interface AuthoritativeCalculationResult {
  items: Array<CheckoutLineItemInput & { sellerName: string; image: string; lineTotalPoisha: number }>;
  subtotalPoisha: number;
  shippingFeePoisha: number;
  discountPoisha: number;
  taxPoisha: number;
  totalPoisha: number;
  currency: 'BDT';
  formattedTotal: string;
}

export class PaymentService {
  readonly stripeGateway = new StripeGateway();
  readonly sslcommerzGateway = new SSLCommerzGateway();
  readonly bkashGateway = new BkashGateway();

  getGateway(provider: PaymentProviderType): PaymentGateway {
    switch (provider) {
      case 'sslcommerz':
        return this.sslcommerzGateway;
      case 'bkash':
        return this.bkashGateway;
      case 'stripe':
      default:
        return this.stripeGateway;
    }
  }

  getProviderStatus() {
    const stripeStatus = getStripeSecretKeyStatus();
    const stripeDiag = getStripeSecretDiagnostics();
    const publishableStatus = getServerStripePublishableKeyStatus();
    return {
      currency: 'BDT' as const,
      stripe: {
        configured: stripeStatus.valid,
        keyValid: stripeStatus.valid,
        sandboxFallbackAvailable: stripeStatus.sandboxFallback,
        keyLength: stripeDiag.length,
        keyPrefix: stripeDiag.prefix,
        publishableKeyValid: publishableStatus.valid,
        publishableKey: publishableStatus.valid ? publishableStatus.publishableKey : undefined,
        publishableKeyError: publishableStatus.error,
        webhookConfigured: this.stripeGateway.hasWebhookSecret(),
        mode: stripeStatus.mode,
        error: stripeStatus.error,
        sandboxNote: stripeStatus.sandboxNote,
      },
      sslcommerz: {
        configured: this.sslcommerzGateway.isConfigured(),
        sandbox: process.env.SSLCOMMERZ_SANDBOX !== 'false',
      },
      bkash: {
        configured: this.bkashGateway.isConfigured(),
        sandbox: process.env.BKASH_SANDBOX !== 'false',
      },
    };
  }

  async calculateAuthoritativeOrder(
    requestedItems: Array<{ productId: string; quantity: number }>,
    idToken?: string,
  ): Promise<AuthoritativeCalculationResult> {
    const validatedItems: AuthoritativeCalculationResult['items'] = [];

    for (const reqItem of requestedItems) {
      const prod = await readAuthoritativeProduct(reqItem.productId, idToken);
      if (!prod) {
        const err = new Error(`Product ${reqItem.productId} no longer exists.`);
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      if (prod.status !== 'active') {
        const err = new Error(`${prod.name} is currently unavailable.`);
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }
      if (prod.stock < reqItem.quantity) {
        const err = new Error(`Insufficient stock for ${prod.name}. Available: ${prod.stock}.`);
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }
      const lineTotalPoisha = Math.round(prod.pricePoisha) * Math.floor(reqItem.quantity);
      validatedItems.push({
        productId: prod.id,
        sellerId: prod.sellerId,
        sellerName: prod.sellerName,
        name: prod.name,
        image: prod.image,
        unitPricePoisha: prod.pricePoisha,
        quantity: reqItem.quantity,
        lineTotalPoisha,
      });
    }

    const settings = await readAuthoritativePlatformSettings(idToken);
    const totals = calculateCheckoutTotalsPoisha({
      items: validatedItems.map((i) => ({
        unitPricePoisha: i.unitPricePoisha,
        quantity: i.quantity,
      })),
      shippingFeeFlatPoisha: settings.shippingFeeFlatPoisha,
      freeShippingThresholdPoisha: settings.freeShippingThresholdPoisha,
      taxPercent: settings.taxPercent,
      discountPoisha: 0,
    });

    return {
      items: validatedItems,
      subtotalPoisha: totals.subtotal,
      shippingFeePoisha: totals.shippingFee,
      discountPoisha: totals.discount,
      taxPoisha: totals.tax,
      totalPoisha: totals.total,
      currency: 'BDT',
      formattedTotal: formatBdtFromPoisha(totals.total),
    };
  }

  async createPayment(params: {
    orderId: string;
    customerId: string;
    customerName: string;
    customerEmail: string;
    customerPhone?: string;
    shippingCity?: string;
    shippingAddressLine?: string;
    shippingCountry?: string;
    provider: PaymentProviderType;
    items: Array<{ productId: string; quantity: number }>;
    baseUrl: string;
    idToken?: string;
  }): Promise<{ calculation: AuthoritativeCalculationResult; checkout: CreateCheckoutResult }> {
    const calculation = await this.calculateAuthoritativeOrder(params.items, params.idToken);
    const gateway = this.getGateway(params.provider);

    const successQuery =
      params.provider === 'stripe'
        ? `checkout=success&provider=${params.provider}&order_id=${encodeURIComponent(params.orderId)}&session_id={CHECKOUT_SESSION_ID}`
        : `checkout=success&provider=${params.provider}&order_id=${encodeURIComponent(params.orderId)}`;

    const checkout = await gateway.createCheckoutSession({
      orderId: params.orderId,
      customerId: params.customerId,
      customerName: params.customerName,
      customerEmail: params.customerEmail,
      customerPhone: params.customerPhone,
      shippingCity: params.shippingCity,
      shippingAddressLine: params.shippingAddressLine,
      shippingCountry: params.shippingCountry,
      items: calculation.items,
      subtotalPoisha: calculation.subtotalPoisha,
      shippingFeePoisha: calculation.shippingFeePoisha,
      discountPoisha: calculation.discountPoisha,
      taxPoisha: calculation.taxPoisha,
      totalPoisha: calculation.totalPoisha,
      currency: 'BDT',
      successUrl: `${params.baseUrl}/dashboard/customer/orders?${successQuery}`,
      failUrl: `${params.baseUrl}/dashboard/customer/orders?checkout=failed&provider=${params.provider}&order_id=${encodeURIComponent(params.orderId)}`,
      cancelUrl: `${params.baseUrl}/dashboard/customer/orders?checkout=cancelled&provider=${params.provider}&order_id=${encodeURIComponent(params.orderId)}`,
      ipnUrl: `${params.baseUrl}/api/payments/sslcommerz/callback`,
    });

    return { calculation, checkout };
  }

  async applyVerifiedPaymentToFirestore(params: {
    orderId: string;
    customerId: string;
    sessionId: string;
    transactionId?: string;
    provider: PaymentProviderType;
    paymentStatus: 'successful' | 'failed' | 'cancelled' | 'refunded';
    amountTotalPoisha?: number;
    currency?: string;
    eventId?: string;
    eventType?: string;
    allowAdminRefund?: boolean;
  }): Promise<{ applied: boolean; reason?: string }> {
    const db = getAdminFirestore();
    if (!db) {
      return { applied: false, reason: 'Firebase Admin Firestore not initialized.' };
    }

    if (params.paymentStatus === 'refunded' && !params.allowAdminRefund) {
      return { applied: false, reason: 'Admin authorization is required to record refunds.' };
    }

    let duplicateEvent = false;
    let alreadyPaid = false;

    try {
      await db.runTransaction(async (tx) => {
        if (params.eventId) {
          const eventRef = db.collection('webhookEvents').doc(params.eventId);
          const eventSnap = await tx.get(eventRef);
          if (eventSnap.exists) {
            duplicateEvent = true;
            return;
          }
          tx.set(eventRef, {
            id: params.eventId,
            provider: params.provider,
            eventType: params.eventType || 'checkout.session.completed',
            orderId: params.orderId,
            processedAt: FieldValue.serverTimestamp(),
          });
        }

        const orderRef = db.collection('orders').doc(params.orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
          throw new Error(`Order ${params.orderId} not found.`);
        }
        const orderData = orderSnap.data() as {
          paymentStatus: string;
          orderStatus: string;
          customerId: string;
          total: number;
          currency: string;
          items: Array<{ productId: string; quantity: number }>;
        };

        if (params.customerId && orderData.customerId && orderData.customerId !== params.customerId) {
          throw new Error('Order does not belong to the authenticated customer.');
        }

        if (
          (orderData.paymentStatus === 'successful' || orderData.paymentStatus === 'paid') &&
          params.paymentStatus === 'successful'
        ) {
          alreadyPaid = true;
          return;
        }

        if (params.paymentStatus === 'successful') {
          const resolvedCurrency = (params.currency || orderData.currency || 'BDT').toUpperCase();
          if (resolvedCurrency !== 'BDT') {
            throw new Error(`Unexpected payment currency (${resolvedCurrency}). Expected BDT.`);
          }
          if (
            typeof params.amountTotalPoisha === 'number' &&
            Number.isFinite(params.amountTotalPoisha) &&
            params.amountTotalPoisha < Math.round(Number(orderData.total || 0))
          ) {
            throw new Error(
              `Verified payment amount (${params.amountTotalPoisha} poisha) is below order total (${orderData.total} poisha).`,
            );
          }

          for (const item of orderData.items || []) {
            const prodRef = db.collection('products').doc(item.productId);
            const prodSnap = await tx.get(prodRef);
            if (!prodSnap.exists) {
              throw new Error(`Product ${item.productId} no longer exists.`);
            }
            const currentStock = Number(prodSnap.data()?.stock ?? 0);
            const qty = Math.max(0, Math.floor(Number(item.quantity || 0)));
            if (currentStock < qty) {
              throw new Error(`Insufficient stock for product ${item.productId} (available: ${currentStock}, requested: ${qty}).`);
            }
            const nextStock = currentStock - qty;
            tx.update(prodRef, {
              stock: nextStock,
              status: nextStock === 0 ? 'out_of_stock' : prodSnap.data()?.status || 'active',
              updatedAt: FieldValue.serverTimestamp(),
            });
          }

          tx.update(orderRef, {
            paymentStatus: 'successful',
            orderStatus: orderData.orderStatus === 'pending' ? 'confirmed' : orderData.orderStatus,
            stripeSessionId: params.sessionId,
            transactionId: params.transactionId || params.sessionId,
            verifiedAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });

          const paymentRef = db.collection('payments').doc(`pay_${params.orderId}`);
          tx.set(paymentRef, {
            id: `pay_${params.orderId}`,
            orderId: params.orderId,
            customerId: orderData.customerId || params.customerId,
            provider: params.provider,
            providerSessionId: params.sessionId,
            transactionId: params.transactionId || params.sessionId,
            amount: params.amountTotalPoisha ?? orderData.total,
            currency: 'BDT',
            status: 'successful',
            verifiedAt: FieldValue.serverTimestamp(),
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          tx.update(orderRef, {
            paymentStatus: params.paymentStatus,
            orderStatus: params.paymentStatus === 'cancelled' ? 'cancelled' : orderData.orderStatus,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      });

      if (duplicateEvent) {
        return { applied: false, reason: 'Webhook event already processed.' };
      }
      if (alreadyPaid) {
        return { applied: false, reason: 'Order payment already verified.' };
      }
      return { applied: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes('PERMISSION_DENIED') || message.includes('7 ')) {
        return {
          applied: false,
          reason:
            'Server-side Firestore writes require IAM permissions on a user-owned Google Cloud project (Starter Tier projects use client SDK + security rules).',
        };
      }
      return { applied: false, reason: message };
    }
  }

  async verifyPayment(params: {
    provider: PaymentProviderType;
    sessionId: string;
    authUserUid: string;
    idToken?: string;
    extra?: Record<string, string>;
  }): Promise<VerifiedSessionResult & { firestoreUpdated?: boolean; firestoreNote?: string }> {
    const gateway = this.getGateway(params.provider);
    const result = await gateway.verifySession(params.sessionId, params.extra);
    if (!result.configured) {
      return result;
    }

    if (result.customerId && result.customerId !== params.authUserUid) {
      const err = new Error('Session does not belong to the authenticated customer.');
      (err as Error & { statusCode?: number }).statusCode = 403;
      throw err;
    }

    if (!result.customerId && result.orderId) {
      const orderRecord = await this.getPaymentStatus(result.orderId, params.authUserUid, params.idToken);
      if (!orderRecord) {
        const err = new Error('Unable to verify order ownership for this payment session.');
        (err as Error & { statusCode?: number }).statusCode = 403;
        throw err;
      }
    }

    if (result.paid && result.orderId) {
      const dbResult = await this.applyVerifiedPaymentToFirestore({
        orderId: result.orderId,
        customerId: params.authUserUid,
        sessionId: result.sessionId,
        transactionId: result.transactionId,
        provider: params.provider,
        paymentStatus: 'successful',
        amountTotalPoisha: result.amountTotalPoisha,
        currency: result.currency || 'BDT',
      });

      return {
        ...result,
        firestoreUpdated: dbResult.applied,
        firestoreNote: dbResult.reason,
      };
    }

    return result;
  }

  async handleWebhook(rawBody: Buffer, signatureHeader: string) {
    const verified = this.stripeGateway.verifyWebhook(rawBody, signatureHeader);
    if (verified.paymentStatus === 'ignored' || !verified.orderId) {
      return { received: true, ignored: true, eventType: verified.eventType };
    }

    const dbResult = await this.applyVerifiedPaymentToFirestore({
      orderId: verified.orderId,
      customerId: verified.customerId || '',
      sessionId: verified.sessionId || '',
      transactionId: verified.transactionId,
      provider: verified.provider,
      paymentStatus: verified.paymentStatus,
      amountTotalPoisha: verified.amountTotalPoisha,
      currency: verified.currency || 'BDT',
      eventId: verified.eventId,
      eventType: verified.eventType,
    });

    return {
      received: true,
      orderId: verified.orderId,
      paymentStatus: verified.paymentStatus,
      firestoreUpdated: dbResult.applied,
      note: dbResult.reason,
    };
  }

  async getPaymentStatus(orderId: string, requesterUid: string, idToken?: string) {
    const adminDb = getAdminFirestore();
    if (adminDb) {
      try {
        const snap = await adminDb.collection('orders').doc(orderId).get();
        if (snap.exists) {
          const data = snap.data() as Record<string, unknown>;
          if (data.customerId !== requesterUid) {
            const err = new Error('Forbidden');
            (err as Error & { statusCode?: number }).statusCode = 403;
            throw err;
          }
          return {
            orderId,
            paymentProvider: data.paymentProvider,
            paymentStatus: data.paymentStatus,
            orderStatus: data.orderStatus,
            transactionId: data.transactionId || data.stripeSessionId || null,
            total: data.total,
            currency: data.currency || 'BDT',
          };
        }
      } catch (err) {
        if ((err as Error & { statusCode?: number }).statusCode === 403) throw err;
      }
    }

    const config = getFirebaseAppletConfig();
    if (config && idToken) {
      const databaseId = config.firestoreDatabaseId || '(default)';
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(databaseId)}/documents/orders/${encodeURIComponent(orderId)}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${idToken}` },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const docBody = (await res.json()) as { fields?: Record<string, { stringValue?: string; integerValue?: string; doubleValue?: number }> };
        const f = docBody.fields || {};
        const ownerId = f.userId?.stringValue || f.customerId?.stringValue;
        if (ownerId && ownerId !== requesterUid) {
          const err = new Error('Forbidden');
          (err as Error & { statusCode?: number }).statusCode = 403;
          throw err;
        }
        return {
          orderId,
          paymentProvider: f.paymentProvider?.stringValue || 'stripe',
          paymentStatus: f.paymentStatus?.stringValue || 'pending',
          orderStatus: f.orderStatus?.stringValue || 'pending',
          transactionId: f.transactionId?.stringValue || f.stripeSessionId?.stringValue || null,
          total: Number(f.total?.integerValue ?? f.total?.doubleValue ?? 0),
          currency: f.currency?.stringValue || 'BDT',
        };
      }
    }

    return null;
  }

  async refundPayment(params: {
    provider: PaymentProviderType;
    orderId: string;
    transactionId: string;
    amountPoisha?: number;
    adminUid?: string;
  }): Promise<RefundPaymentResult> {
    if (!params.adminUid) {
      const err = new Error('Administrator authorization required to issue refunds.');
      (err as Error & { statusCode?: number }).statusCode = 403;
      throw err;
    }

    const gateway = this.getGateway(params.provider);
    const refund = await gateway.refundPayment(params.transactionId, params.amountPoisha);
    if (refund.refunded) {
      await this.applyVerifiedPaymentToFirestore({
        orderId: params.orderId,
        customerId: '',
        sessionId: params.transactionId,
        transactionId: refund.refundId || params.transactionId,
        provider: params.provider,
        paymentStatus: 'refunded',
        amountTotalPoisha: refund.amountPoisha,
        currency: 'BDT',
        allowAdminRefund: true,
      });
    }
    return refund;
  }
}

export const paymentService = new PaymentService();
