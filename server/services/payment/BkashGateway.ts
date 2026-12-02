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
 * Modular bKash Tokenized Checkout Adapter for Bangladesh BDT payments.
 * Requires BKASH_APP_KEY, BKASH_APP_SECRET, BKASH_USERNAME, and BKASH_PASSWORD.
 */
export class BkashGateway implements PaymentGateway {
  readonly providerName = 'bkash' as const;

  private getCredentials(): {
    appKey: string;
    appSecret: string;
    username: string;
    password: string;
    baseUrl: string;
  } | null {
    const appKey = process.env.BKASH_APP_KEY?.trim();
    const appSecret = process.env.BKASH_APP_SECRET?.trim();
    const username = process.env.BKASH_USERNAME?.trim();
    const password = process.env.BKASH_PASSWORD?.trim();
    if (!appKey || !appSecret || !username || !password) return null;
    const isSandbox = process.env.BKASH_SANDBOX !== 'false';
    return {
      appKey,
      appSecret,
      username,
      password,
      baseUrl: isSandbox
        ? 'https://tokenized.sandbox.bka.sh/v1.2.0-beta'
        : 'https://tokenized.pay.bka.sh/v1.2.0-beta',
    };
  }

  isConfigured(): boolean {
    return Boolean(this.getCredentials());
  }

  private async grantToken(): Promise<{ idToken: string; appKey: string; baseUrl: string }> {
    const creds = this.getCredentials();
    if (!creds) {
      throw new Error('bKash merchant credentials are not configured.');
    }
    const res = await fetch(`${creds.baseUrl}/tokenized/checkout/token/grant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        username: creds.username,
        password: creds.password,
      },
      body: JSON.stringify({
        app_key: creds.appKey,
        app_secret: creds.appSecret,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = (await res.json()) as { id_token?: string; statusMessage?: string };
    if (!res.ok || !data.id_token) {
      throw new Error(data.statusMessage || 'Unable to obtain bKash authorization token.');
    }
    return { idToken: data.id_token, appKey: creds.appKey, baseUrl: creds.baseUrl };
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        provider: 'bkash',
        code: 'BKASH_NOT_CONFIGURED',
        message:
          'bKash merchant credentials (BKASH_APP_KEY, BKASH_APP_SECRET, BKASH_USERNAME, BKASH_PASSWORD) are not configured. Configure sandbox or live merchant credentials to enable bKash checkout.',
      };
    }

    try {
      const token = await this.grantToken();
      const res = await fetch(`${token.baseUrl}/tokenized/checkout/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: token.idToken,
          'X-APP-Key': token.appKey,
        },
        body: JSON.stringify({
          mode: '0011',
          payerReference: input.customerId,
          callbackURL: input.successUrl,
          amount: poishaToTaka(input.totalPoisha).toFixed(2),
          currency: 'BDT',
          intent: 'sale',
          merchantInvoiceNumber: input.orderId,
        }),
        signal: AbortSignal.timeout(10000),
      });

      const rawText = await res.text();
      let data: {
        paymentID?: string;
        bkashURL?: string;
        statusCode?: string;
        statusMessage?: string;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        return {
          configured: true,
          provider: 'bkash',
          code: 'BKASH_INVALID_RESPONSE',
          message: 'bKash gateway returned an unexpected response. Verify sandbox/live merchant credentials.',
        };
      }

      if (!res.ok || !data.paymentID || !data.bkashURL) {
        return {
          configured: true,
          provider: 'bkash',
          code: 'BKASH_CREATE_FAILED',
          message: data.statusMessage || 'bKash payment session creation failed.',
        };
      }

      return {
        configured: true,
        provider: 'bkash',
        sessionId: data.paymentID,
        transactionId: data.paymentID,
        checkoutUrl: data.bkashURL,
      };
    } catch (err) {
      return {
        configured: true,
        provider: 'bkash',
        code: 'BKASH_NETWORK_ERROR',
        message: err instanceof Error ? err.message : 'Unable to reach bKash gateway.',
      };
    }
  }

  async verifySession(paymentId: string): Promise<VerifiedSessionResult> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        paid: false,
        provider: 'bkash',
        sessionId: paymentId,
        paymentStatus: 'pending',
        message: 'bKash merchant credentials are not configured on the server.',
      };
    }

    const token = await this.grantToken();
    const res = await fetch(`${token.baseUrl}/tokenized/checkout/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: token.idToken,
        'X-APP-Key': token.appKey,
      },
      body: JSON.stringify({ paymentID: paymentId }),
      signal: AbortSignal.timeout(10000),
    });

    const data = (await res.json()) as {
      paymentID?: string;
      trxID?: string;
      transactionStatus?: string;
      amount?: string;
      currency?: string;
      merchantInvoiceNumber?: string;
      statusMessage?: string;
    };

    const paid = data.transactionStatus === 'Completed';
    return {
      configured: true,
      paid,
      provider: 'bkash',
      sessionId: data.paymentID || paymentId,
      transactionId: data.trxID || data.paymentID || paymentId,
      orderId: data.merchantInvoiceNumber,
      amountTotalPoisha: data.amount ? takaToPoisha(Number(data.amount)) : undefined,
      currency: (data.currency || 'BDT').toUpperCase(),
      paymentStatus: paid ? 'successful' : 'failed',
      message: data.statusMessage,
    };
  }

  verifyWebhook(_rawBody: Buffer, _signatureHeader: string): VerifiedWebhookEvent {
    throw new Error('bKash tokenized checkout verifies completion via callback paymentID execution.');
  }

  async refundPayment(_transactionId: string, _amountPoisha?: number): Promise<RefundPaymentResult> {
    return {
      configured: this.isConfigured(),
      refunded: false,
      provider: 'bkash',
      status: 'manual_merchant_portal_required',
      message: 'bKash refunds require trxID + paymentID refund call via bKash Merchant Portal/API.',
    };
  }
}
