import { poishaToTaka, takaToPoisha } from '../../../shared/currency.ts';
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentGateway,
  RefundPaymentResult,
  VerifiedSessionResult,
  VerifiedWebhookEvent,
} from './PaymentGateway.ts';

/**
 * Modular SSLCOMMERZ Gateway Adapter for Bangladesh merchant accounts (BDT).
 * Uses real SSLCOMMERZ v4 Session Initiation & Validation API when merchant secrets are provided.
 */
export class SSLCommerzGateway implements PaymentGateway {
  readonly providerName = 'sslcommerz' as const;

  private getCredentials(): { storeId: string; storePassword: string; baseUrl: string } | null {
    const storeId = process.env.SSLCOMMERZ_STORE_ID?.trim();
    const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD?.trim();
    if (!storeId || !storePassword) return null;
    const isSandbox = process.env.SSLCOMMERZ_SANDBOX !== 'false';
    return {
      storeId,
      storePassword,
      baseUrl: isSandbox ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com',
    };
  }

  isConfigured(): boolean {
    return Boolean(this.getCredentials());
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const creds = this.getCredentials();
    if (!creds) {
      return {
        configured: false,
        provider: 'sslcommerz',
        code: 'SSLCOMMERZ_NOT_CONFIGURED',
        message:
          'SSLCOMMERZ merchant credentials (SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD) are not configured. Configure sandbox or live merchant credentials to enable SSLCOMMERZ BDT checkout.',
      };
    }

    const totalTaka = poishaToTaka(input.totalPoisha).toFixed(2);
    const params = new URLSearchParams({
      store_id: creds.storeId,
      store_passwd: creds.storePassword,
      total_amount: totalTaka,
      currency: 'BDT',
      tran_id: input.orderId,
      success_url: input.successUrl,
      fail_url: input.failUrl,
      cancel_url: input.cancelUrl,
      ...(input.ipnUrl ? { ipn_url: input.ipnUrl } : {}),
      shipping_method: 'Courier',
      product_name: input.items.map((i) => i.name).join(', ').slice(0, 250) || 'VentureSphere Order',
      product_category: 'Marketplace',
      product_profile: 'general',
      cus_name: input.customerName || 'Customer',
      cus_email: input.customerEmail || 'customer@venturesphere.local',
      cus_add1: input.shippingAddressLine || 'Dhaka',
      cus_city: input.shippingCity || 'Dhaka',
      cus_country: input.shippingCountry || 'Bangladesh',
      cus_phone: input.customerPhone || '01700000000',
      ship_name: input.customerName || 'Customer',
      ship_add1: input.shippingAddressLine || 'Dhaka',
      ship_city: input.shippingCity || 'Dhaka',
      ship_country: input.shippingCountry || 'Bangladesh',
      ship_postcode: '1200',
      value_a: input.orderId,
      value_b: input.customerId,
    });

    try {
      const response = await fetch(`${creds.baseUrl}/gwprocess/v4/api.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: AbortSignal.timeout(10000),
      });

      const rawText = await response.text();
      let payload: {
        status?: string;
        GatewayPageURL?: string;
        sessionkey?: string;
        failedreason?: string;
      } = {};
      try {
        payload = JSON.parse(rawText);
      } catch {
        return {
          configured: true,
          provider: 'sslcommerz',
          code: 'SSLCOMMERZ_INVALID_RESPONSE',
          message: 'SSLCOMMERZ gateway returned a non-JSON response. Verify sandbox/live store credentials.',
        };
      }

      if (!response.ok || payload.status !== 'SUCCESS' || !payload.GatewayPageURL) {
        return {
          configured: true,
          provider: 'sslcommerz',
          code: 'SSLCOMMERZ_SESSION_FAILED',
          message: payload.failedreason || 'SSLCOMMERZ rejected the session initiation request.',
        };
      }

      return {
        configured: true,
        provider: 'sslcommerz',
        sessionId: payload.sessionkey || input.orderId,
        transactionId: input.orderId,
        checkoutUrl: payload.GatewayPageURL,
      };
    } catch (err) {
      return {
        configured: true,
        provider: 'sslcommerz',
        code: 'SSLCOMMERZ_NETWORK_ERROR',
        message: err instanceof Error ? err.message : 'Unable to reach SSLCOMMERZ gateway.',
      };
    }
  }

  async verifySession(sessionId: string, extra?: Record<string, string>): Promise<VerifiedSessionResult> {
    const creds = this.getCredentials();
    if (!creds) {
      return {
        configured: false,
        paid: false,
        provider: 'sslcommerz',
        sessionId,
        paymentStatus: 'pending',
        message: 'SSLCOMMERZ merchant credentials are not configured on the server.',
      };
    }

    const valId = extra?.valId || sessionId;
    const validateUrl = new URL(`${creds.baseUrl}/validator/api/validationserverAPI.php`);
    validateUrl.searchParams.set('val_id', valId);
    validateUrl.searchParams.set('store_id', creds.storeId);
    validateUrl.searchParams.set('store_passwd', creds.storePassword);
    validateUrl.searchParams.set('format', 'json');

    const response = await fetch(validateUrl.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(10000),
    });
    const data = (await response.json()) as {
      status?: string;
      tran_id?: string;
      val_id?: string;
      bank_tran_id?: string;
      amount?: string;
      currency_type?: string;
      value_a?: string;
      value_b?: string;
    };

    const valid = data.status === 'VALID' || data.status === 'VALIDATED';
    const amountPoisha = data.amount ? takaToPoisha(Number(data.amount)) : undefined;

    return {
      configured: true,
      paid: valid,
      provider: 'sslcommerz',
      sessionId: data.val_id || valId,
      transactionId: data.bank_tran_id || data.tran_id || valId,
      orderId: data.value_a || data.tran_id,
      customerId: data.value_b,
      amountTotalPoisha: amountPoisha,
      currency: (data.currency_type || 'BDT').toUpperCase(),
      paymentStatus: valid ? 'successful' : 'failed',
    };
  }

  verifyWebhook(_rawBody: Buffer, _signatureHeader: string): VerifiedWebhookEvent {
    throw new Error('SSLCOMMERZ IPN callbacks are verified via validationserverAPI val_id check.');
  }

  async refundPayment(_transactionId: string, _amountPoisha?: number): Promise<RefundPaymentResult> {
    return {
      configured: this.isConfigured(),
      refunded: false,
      provider: 'sslcommerz',
      status: 'manual_merchant_portal_required',
      message: 'SSLCOMMERZ refunds require bank_tran_id disbursement through the SSLCOMMERZ Merchant API/Portal.',
    };
  }
}
