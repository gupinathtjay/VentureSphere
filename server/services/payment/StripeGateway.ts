import Stripe from 'stripe';
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentGateway,
  RefundPaymentResult,
  VerifiedSessionResult,
  VerifiedWebhookEvent,
} from './PaymentGateway.ts';

const VALID_STRIPE_SECRET_PREFIXES = ['sk_test_', 'sk_live_', 'rk_test_', 'rk_live_'] as const;

export function normalizeEnvSecret(raw: string | undefined, varName?: string): string {
  let value = (raw || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (varName && value.startsWith(`${varName}=`)) {
    value = value.slice(varName.length + 1).trim();
  }
  while (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

export function getNormalizedStripeSecretKey(): string {
  return normalizeEnvSecret(process.env.STRIPE_SECRET_KEY, 'STRIPE_SECRET_KEY');
}

export interface StripeKeyStatus {
  configured: boolean;
  valid: boolean;
  sandboxFallback: boolean;
  mode: 'test' | 'live' | 'placeholder' | 'invalid' | 'missing';
  error?: string;
  sandboxNote?: string;
}

export interface StripeSecretDiagnostics {
  present: boolean;
  length: number;
  prefix: 'sk_test_' | 'sk_live_' | 'rk_test_' | 'rk_live_' | 'MY_' | 'other' | 'none';
  valid: boolean;
  sandboxFallbackActive: boolean;
}

export function isSandboxFallbackAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.ALLOW_SANDBOX_PAYMENTS === 'true';
}

export function getStripeSecretDiagnostics(): StripeSecretDiagnostics {
  const key = getNormalizedStripeSecretKey();
  let prefix: StripeSecretDiagnostics['prefix'] = 'none';
  if (key.length > 0) {
    if (key.startsWith('sk_test_')) prefix = 'sk_test_';
    else if (key.startsWith('sk_live_')) prefix = 'sk_live_';
    else if (key.startsWith('rk_test_')) prefix = 'rk_test_';
    else if (key.startsWith('rk_live_')) prefix = 'rk_live_';
    else if (key.startsWith('MY_')) prefix = 'MY_';
    else prefix = 'other';
  }
  const hasValidPrefix = VALID_STRIPE_SECRET_PREFIXES.some((p) => key.startsWith(p));
  const valid = hasValidPrefix && key.length >= 24 && !key.startsWith('MY_');
  const sandboxFallbackActive =
    isSandboxFallbackAllowed() && !valid && (!key || key.startsWith('MY_') || key.length < 20);
  return {
    present: key.length > 0,
    length: key.length,
    prefix,
    valid,
    sandboxFallbackActive,
  };
}

export function getStripeSecretKeyStatus(): StripeKeyStatus {
  const key = getNormalizedStripeSecretKey();
  const allowSandbox = isSandboxFallbackAllowed();
  if (!key || key.startsWith('MY_')) {
    return {
      configured: false,
      valid: false,
      sandboxFallback: allowSandbox,
      mode: 'missing',
      ...(allowSandbox
        ? {
            sandboxNote:
              'STRIPE_SECRET_KEY is not configured yet. Demo / Sandbox Fallback is active in this non-production environment so you can test checkout without blocking orders.',
          }
        : {
            error:
              'STRIPE_SECRET_KEY is not configured in this production environment. Live Stripe payments are disabled until valid credentials are set.',
          }),
    };
  }

  if (key.length < 20) {
    return {
      configured: false,
      valid: false,
      sandboxFallback: allowSandbox,
      mode: 'placeholder',
      ...(allowSandbox
        ? {
            sandboxNote: `STRIPE_SECRET_KEY currently contains a ${key.length}-character placeholder value. Demo / Sandbox Fallback is active in this non-production environment so you can test checkout smoothly.`,
          }
        : {
            error:
              'STRIPE_SECRET_KEY contains an invalid placeholder value in production. Live Stripe payments are blocked until a valid key is configured.',
          }),
    };
  }

  const hasValidPrefix = VALID_STRIPE_SECRET_PREFIXES.some((prefix) => key.startsWith(prefix));
  if (!hasValidPrefix || key.length < 24) {
    const reason = !hasValidPrefix
      ? `must start with sk_test_ or sk_live_ (received ${key.length}-character value)`
      : `key is too short (${key.length} characters)`;
    return {
      configured: false,
      valid: false,
      sandboxFallback: false,
      mode: 'invalid',
      error: `STRIPE_SECRET_KEY in environment variables is invalid: ${reason}. Update STRIPE_SECRET_KEY in AI Studio Secrets with your full sk_test_... key and restart/reload.`,
    };
  }

  return {
    configured: true,
    valid: true,
    sandboxFallback: false,
    mode: key.startsWith('sk_live_') || key.startsWith('rk_live_') ? 'live' : 'test',
  };
}

const VALID_STRIPE_PUBLISHABLE_PREFIXES = ['pk_test_', 'pk_live_'] as const;

export function getServerStripePublishableKeyStatus(): Omit<StripeKeyStatus, 'sandboxFallback'> & { publishableKey?: string } {
  const key = normalizeEnvSecret(process.env.VITE_STRIPE_PUBLISHABLE_KEY, 'VITE_STRIPE_PUBLISHABLE_KEY');
  if (!key || key.startsWith('MY_')) {
    return {
      configured: false,
      valid: false,
      mode: 'missing',
      error:
        'VITE_STRIPE_PUBLISHABLE_KEY is not configured in AI Studio Secrets. Add your Stripe publishable key (pk_test_...).',
    };
  }

  const hasValidPrefix = VALID_STRIPE_PUBLISHABLE_PREFIXES.some((prefix) => key.startsWith(prefix));
  if (!hasValidPrefix || key.length < 20) {
    return {
      configured: false,
      valid: false,
      mode: 'invalid',
      error:
        'VITE_STRIPE_PUBLISHABLE_KEY in AI Studio Secrets is invalid (must start with pk_test_ or pk_live_).',
    };
  }

  return {
    configured: true,
    valid: true,
    mode: key.startsWith('pk_live_') ? 'live' : 'test',
    publishableKey: key,
  };
}

export function getBdtToUsdRate(): number {
  const raw = Number(process.env.BDT_TO_USD_RATE || '0.0083');
  return Number.isFinite(raw) && raw > 0 ? raw : 0.0083;
}

export function poishaToUsdCents(poisha: number, bdtToUsdRate: number): number {
  const taka = Math.max(0, Number(poisha)) / 100;
  // Standard multiplier: 1 BDT * 0.0083 = $0.0083 USD (also handles >1 inverse rates safely)
  const usd = bdtToUsdRate < 1 ? taka * bdtToUsdRate : taka / bdtToUsdRate;
  return Math.max(1, Math.round(usd * 100));
}

function isStripeCurrencyUnsupportedError(err: unknown): boolean {
  const e = err as { code?: string; param?: string; message?: string };
  const msg = (e?.message || '').toLowerCase();
  return (
    e?.param === 'currency' ||
    e?.param?.includes('currency') === true ||
    msg.includes('invalid currency') ||
    msg.includes('currency is not supported') ||
    msg.includes('does not support') && msg.includes('currency')
  );
}

function isStripeAmountTooSmallError(err: unknown): boolean {
  const e = err as { code?: string; message?: string };
  const msg = (e?.message || '').toLowerCase();
  return (
    e?.code === 'amount_too_small' ||
    msg.includes('must be at least') ||
    msg.includes('amount too small') ||
    msg.includes('total amount due')
  );
}

function isStripeAuthError(err: unknown): boolean {
  const e = err as { type?: string; statusCode?: number; message?: string };
  return (
    e?.type === 'StripeAuthenticationError' ||
    e?.statusCode === 401 ||
    (e?.message || '').toLowerCase().includes('invalid api key')
  );
}

export class StripeGateway implements PaymentGateway {
  readonly providerName = 'stripe' as const;

  private getClient(): Stripe | null {
    const status = getStripeSecretKeyStatus();
    if (!status.valid) return null;
    return new Stripe(getNormalizedStripeSecretKey());
  }

  isConfigured(): boolean {
    return getStripeSecretKeyStatus().valid;
  }

  hasWebhookSecret(): boolean {
    const secret = normalizeEnvSecret(process.env.STRIPE_WEBHOOK_SECRET, 'STRIPE_WEBHOOK_SECRET');
    return secret.startsWith('whsec_') && secret.length >= 16;
  }

  private async buildAndCreateSession(params: {
    stripe: Stripe;
    input: CreateCheckoutInput;
    stripeCurrency: 'bdt' | 'usd';
    rateBdtPerUsd?: number;
  }): Promise<Stripe.Checkout.Session> {
    const { stripe, input, stripeCurrency, rateBdtPerUsd = 120 } = params;
    const convertUnit = (poisha: number) =>
      stripeCurrency === 'bdt'
        ? Math.max(1, Math.round(poisha))
        : poishaToUsdCents(poisha, rateBdtPerUsd);

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = input.items.map((item) => ({
      price_data: {
        currency: stripeCurrency,
        product_data: {
          name:
            stripeCurrency === 'usd'
              ? `${item.name} (BDT ৳${Math.round(item.unitPricePoisha / 100).toLocaleString('en-BD')})`
              : item.name,
          metadata: { productId: item.productId },
        },
        unit_amount: convertUnit(item.unitPricePoisha),
      },
      quantity: item.quantity,
    }));

    if (input.shippingFeePoisha > 0) {
      lineItems.push({
        price_data: {
          currency: stripeCurrency,
          product_data: {
            name: 'Standard Platform Shipping (BDT)',
          },
          unit_amount: convertUnit(input.shippingFeePoisha),
        },
        quantity: 1,
      });
    }

    if (input.taxPoisha > 0) {
      lineItems.push({
        price_data: {
          currency: stripeCurrency,
          product_data: {
            name: 'Applicable Tax / VAT',
          },
          unit_amount: convertUnit(input.taxPoisha),
        },
        quantity: 1,
      });
    }

    let discounts: Stripe.Checkout.SessionCreateParams.Discount[] | undefined;
    if (input.discountPoisha > 0) {
      const coupon = await stripe.coupons.create({
        amount_off: convertUnit(input.discountPoisha),
        currency: stripeCurrency,
        duration: 'once',
        name: `Order Discount (${input.orderId})`,
      });
      discounts = [{ coupon: coupon.id }];
    }

    const totalUsdCents = lineItems.reduce(
      (sum, li) => sum + (li.price_data?.unit_amount || 0) * (li.quantity || 1),
      0,
    );
    if (stripeCurrency === 'usd' && totalUsdCents < 50) {
      const err = new Error(
        `Order total (৳ ${(input.totalPoisha / 100).toFixed(2)}) is below Stripe's $0.50 USD minimum (~৳ 65 BDT). Increase order amount or pay via SSLCOMMERZ / bKash.`,
      );
      (err as Error & { code?: string }).code = 'amount_too_small';
      throw err;
    }

    return stripe.checkout.sessions.create(
      {
        mode: 'payment',
        customer_email: input.customerEmail,
        line_items: lineItems,
        ...(discounts ? { discounts } : {}),
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        metadata: {
          orderId: input.orderId,
          customerId: input.customerId,
          originalCurrency: 'BDT',
          originalTotalPoisha: String(input.totalPoisha),
          chargedCurrency: stripeCurrency.toUpperCase(),
          ...(stripeCurrency === 'usd' ? { exchangeRateBdtPerUsd: String(rateBdtPerUsd) } : {}),
        },
      },
      {
        idempotencyKey: `checkout_${input.orderId}_${stripeCurrency}`,
      },
    );
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const keyStatus = getStripeSecretKeyStatus();
    if (!keyStatus.valid) {
      if (keyStatus.sandboxFallback) {
        const sandboxSessionId = `cs_sandbox_${input.orderId}`;
        const resolvedUrl = input.successUrl.replace(
          '{CHECKOUT_SESSION_ID}',
          encodeURIComponent(sandboxSessionId),
        );
        const separator = resolvedUrl.includes('?') ? '&' : '?';
        const sandboxUrl = resolvedUrl.includes('mode=sandbox')
          ? resolvedUrl
          : `${resolvedUrl}${separator}mode=sandbox`;
        return {
          configured: true,
          sandboxFallback: true,
          provider: 'stripe',
          sessionId: sandboxSessionId,
          transactionId: `pi_sandbox_${input.orderId}`,
          checkoutUrl: sandboxUrl,
          message:
            keyStatus.sandboxNote ||
            'Demo / Sandbox Fallback checkout session created because STRIPE_SECRET_KEY is not yet active.',
        };
      }
      return {
        configured: false,
        provider: 'stripe',
        code: 'STRIPE_KEY_INVALID',
        message: keyStatus.error,
      };
    }

    const stripe = new Stripe(getNormalizedStripeSecretKey());

    try {
      const session = await this.buildAndCreateSession({
        stripe,
        input,
        stripeCurrency: 'bdt',
      });

      return {
        configured: true,
        provider: 'stripe',
        sessionId: session.id,
        transactionId: typeof session.payment_intent === 'string' ? session.payment_intent : session.id,
        checkoutUrl: session.url ?? undefined,
      };
    } catch (primaryErr) {
      if (isStripeAuthError(primaryErr)) {
        return {
          configured: false,
          provider: 'stripe',
          code: 'STRIPE_KEY_INVALID',
          message:
            'Stripe rejected STRIPE_SECRET_KEY as invalid. Verify that STRIPE_SECRET_KEY in AI Studio Secrets is a valid sk_test_... key from your Stripe Dashboard.',
        };
      }

      // If Stripe account does not support BDT directly, convert cleanly to USD cents
      if (isStripeCurrencyUnsupportedError(primaryErr)) {
        const rate = getBdtToUsdRate();
        try {
          const usdSession = await this.buildAndCreateSession({
            stripe,
            input,
            stripeCurrency: 'usd',
            rateBdtPerUsd: rate,
          });
          return {
            configured: true,
            provider: 'stripe',
            sessionId: usdSession.id,
            transactionId:
              typeof usdSession.payment_intent === 'string'
                ? usdSession.payment_intent
                : usdSession.id,
            checkoutUrl: usdSession.url ?? undefined,
            message: `BDT ৳ ${(input.totalPoisha / 100).toLocaleString('en-BD')} converted to USD (${rate < 1 ? `1 BDT = $${rate} USD` : `৳ ${rate}/USD`}) for Stripe test checkout.`,
          };
        } catch (fallbackErr) {
          if (isStripeAmountTooSmallError(fallbackErr)) {
            return {
              configured: true,
              provider: 'stripe',
              code: 'STRIPE_AMOUNT_TOO_SMALL',
              message:
                fallbackErr instanceof Error
                  ? fallbackErr.message
                  : 'Order total is below Stripe minimum ($0.50 USD / approx. ৳ 65 BDT).',
            };
          }
          return {
            configured: true,
            provider: 'stripe',
            code: 'STRIPE_SESSION_FAILED',
            message:
              fallbackErr instanceof Error
                ? fallbackErr.message
                : 'Unable to create Stripe Checkout session.',
          };
        }
      }

      if (isStripeAmountTooSmallError(primaryErr)) {
        return {
          configured: true,
          provider: 'stripe',
          code: 'STRIPE_AMOUNT_TOO_SMALL',
          message:
            'Stripe requires a minimum order equivalent to $0.50 USD (approx. ৳ 65 BDT). Increase your cart total or choose SSLCOMMERZ / bKash.',
        };
      }

      return {
        configured: true,
        provider: 'stripe',
        code: 'STRIPE_SESSION_FAILED',
        message:
          primaryErr instanceof Error
            ? primaryErr.message
            : 'Unable to create Stripe Checkout session.',
      };
    }
  }

  async verifySession(sessionId: string): Promise<VerifiedSessionResult> {
    const keyStatus = getStripeSecretKeyStatus();
    if (sessionId.startsWith('cs_sandbox_') && !keyStatus.valid && keyStatus.sandboxFallback) {
      const orderId = sessionId.slice('cs_sandbox_'.length);
      return {
        configured: true,
        paid: true,
        sandboxFallback: true,
        provider: 'stripe',
        sessionId,
        transactionId: `pi_sandbox_${orderId}`,
        orderId: orderId || undefined,
        currency: 'BDT',
        paymentStatus: 'successful',
        message: 'Demo / Sandbox Fallback payment verified.',
      };
    }

    const stripe = this.getClient();
    if (!stripe) {
      return {
        configured: false,
        paid: false,
        provider: 'stripe',
        sessionId,
        paymentStatus: 'pending',
        message: keyStatus.error || 'STRIPE_SECRET_KEY is not configured on the server.',
      };
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const paid = session.payment_status === 'paid';
    const transactionId =
      typeof session.payment_intent === 'string' ? session.payment_intent : session.id;
    const originalTotalPoisha = Number(session.metadata?.originalTotalPoisha);
    const amountTotalPoisha =
      session.metadata?.originalCurrency === 'BDT' && Number.isFinite(originalTotalPoisha) && originalTotalPoisha > 0
        ? Math.round(originalTotalPoisha)
        : typeof session.amount_total === 'number'
          ? session.amount_total
          : undefined;

    return {
      configured: true,
      paid,
      provider: 'stripe',
      sessionId: session.id,
      transactionId,
      orderId: session.metadata?.orderId,
      customerId: session.metadata?.customerId,
      amountTotalPoisha,
      currency: 'BDT',
      paymentStatus: paid ? 'successful' : session.status === 'expired' ? 'cancelled' : 'pending',
    };
  }

  verifyWebhook(rawBody: Buffer, signatureHeader: string): VerifiedWebhookEvent {
    const stripe = this.getClient();
    const webhookSecret = normalizeEnvSecret(process.env.STRIPE_WEBHOOK_SECRET, 'STRIPE_WEBHOOK_SECRET');
    if (!stripe || !webhookSecret) {
      throw new Error('Stripe webhook verification requires valid STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.');
    }

    const event = stripe.webhooks.constructEvent(rawBody, signatureHeader, webhookSecret);
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const session = event.data.object as Stripe.Checkout.Session;
      const originalTotalPoisha = Number(session.metadata?.originalTotalPoisha);
      const amountTotalPoisha =
        session.metadata?.originalCurrency === 'BDT' && Number.isFinite(originalTotalPoisha) && originalTotalPoisha > 0
          ? Math.round(originalTotalPoisha)
          : typeof session.amount_total === 'number'
            ? session.amount_total
            : undefined;
      return {
        eventId: event.id,
        eventType: event.type,
        provider: 'stripe',
        orderId: session.metadata?.orderId,
        customerId: session.metadata?.customerId,
        sessionId: session.id,
        transactionId: typeof session.payment_intent === 'string' ? session.payment_intent : session.id,
        amountTotalPoisha,
        currency: 'BDT',
        paymentStatus: session.payment_status === 'paid' ? 'successful' : 'ignored',
      };
    }

    if (event.type === 'checkout.session.async_payment_failed') {
      const session = event.data.object as Stripe.Checkout.Session;
      return {
        eventId: event.id,
        eventType: event.type,
        provider: 'stripe',
        orderId: session.metadata?.orderId,
        customerId: session.metadata?.customerId,
        sessionId: session.id,
        paymentStatus: 'failed',
      };
    }

    if (event.type === 'checkout.session.expired') {
      const session = event.data.object as Stripe.Checkout.Session;
      return {
        eventId: event.id,
        eventType: event.type,
        provider: 'stripe',
        orderId: session.metadata?.orderId,
        customerId: session.metadata?.customerId,
        sessionId: session.id,
        paymentStatus: 'cancelled',
      };
    }

    return {
      eventId: event.id,
      eventType: event.type,
      provider: 'stripe',
      paymentStatus: 'ignored',
    };
  }

  async refundPayment(transactionId: string, amountPoisha?: number): Promise<RefundPaymentResult> {
    const keyStatus = getStripeSecretKeyStatus();
    const stripe = this.getClient();
    if (!stripe) {
      return {
        configured: false,
        refunded: false,
        provider: 'stripe',
        status: 'not_configured',
        message: keyStatus.error || 'STRIPE_SECRET_KEY is not configured on the server.',
      };
    }

    let paymentIntentId = transactionId;
    if (transactionId.startsWith('cs_')) {
      const session = await stripe.checkout.sessions.retrieve(transactionId);
      if (typeof session.payment_intent === 'string') {
        paymentIntentId = session.payment_intent;
      }
    }

    const refund = await stripe.refunds.create({
      payment_intent: paymentIntentId,
      ...(typeof amountPoisha === 'number' && amountPoisha > 0 ? { amount: Math.round(amountPoisha) } : {}),
    });

    return {
      configured: true,
      refunded: refund.status === 'succeeded' || refund.status === 'pending',
      provider: 'stripe',
      refundId: refund.id,
      amountPoisha: refund.amount,
      status: refund.status || 'pending',
    };
  }
}
