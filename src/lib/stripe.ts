import { loadStripe, type Stripe } from '@stripe/stripe-js';

export interface StripePublishableKeyStatus {
  configured: boolean;
  valid: boolean;
  mode: 'test' | 'live' | 'invalid' | 'missing';
  error?: string;
}

const VALID_PUBLISHABLE_KEY_PREFIXES = ['pk_test_', 'pk_live_'] as const;

function normalizePublishableKey(raw: string | undefined): string {
  let value = String(raw || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (value.startsWith('VITE_STRIPE_PUBLISHABLE_KEY=')) {
    value = value.slice('VITE_STRIPE_PUBLISHABLE_KEY='.length).trim();
  }
  while (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

export function getStripePublishableKey(runtimeFallbackKey?: string): string {
  const buildTimeKey = normalizePublishableKey(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY);
  if (buildTimeKey && !buildTimeKey.startsWith('MY_')) {
    return buildTimeKey;
  }
  return normalizePublishableKey(runtimeFallbackKey);
}

export function getStripePublishableKeyStatus(
  runtimeFallbackKey?: string,
  runtimeError?: string,
): StripePublishableKeyStatus {
  const key = getStripePublishableKey(runtimeFallbackKey);
  if (!key || key.startsWith('MY_')) {
    return {
      configured: false,
      valid: false,
      mode: 'missing',
      error:
        runtimeError ||
        'VITE_STRIPE_PUBLISHABLE_KEY is not set. Add your Stripe publishable key (pk_test_...) in AI Studio Secrets.',
    };
  }

  const hasValidPrefix = VALID_PUBLISHABLE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
  if (!hasValidPrefix || key.length < 20) {
    return {
      configured: false,
      valid: false,
      mode: 'invalid',
      error:
        'VITE_STRIPE_PUBLISHABLE_KEY is invalid. It must be a real Stripe publishable key starting with pk_test_ or pk_live_.',
    };
  }

  return {
    configured: true,
    valid: true,
    mode: key.startsWith('pk_live_') ? 'live' : 'test',
  };
}

let stripePromise: Promise<Stripe | null> | null = null;
let cachedKey = '';

export function getStripeJs(runtimeFallbackKey?: string): Promise<Stripe | null> {
  const status = getStripePublishableKeyStatus(runtimeFallbackKey);
  if (!status.valid) {
    return Promise.resolve(null);
  }
  const key = getStripePublishableKey(runtimeFallbackKey);
  if (!stripePromise || cachedKey !== key) {
    cachedKey = key;
    stripePromise = loadStripe(key);
  }
  return stripePromise;
}
