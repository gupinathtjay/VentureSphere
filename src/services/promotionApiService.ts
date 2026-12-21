import type { PromotionPackage } from '../../shared/types.ts';
import { auth } from '../lib/firebase.ts';

export interface CreatePromoCheckoutResponse {
  mode: 'stripe' | 'test_sandbox';
  isTestPayment: boolean;
  provider: 'stripe' | 'test_sandbox';
  sessionId: string;
  checkoutUrl?: string;
  challengeSignature?: string;
  expiresAt?: string;
  package: PromotionPackage;
  message?: string;
}

export interface VerifyPromoPaymentResponse {
  verified: boolean;
  isTestPayment: boolean;
  provider: 'stripe' | 'test_sandbox';
  sessionId: string;
  transactionId: string;
  amountPoisha: number;
  verificationProof: string;
  verifiedAt: string;
  firestoreUpdated: boolean;
}

export interface CheckPromoReceiptResponse {
  found: boolean;
  verified: boolean;
  source: 'stripe_verified' | 'hmac_test_verified' | 'stripe_live_check' | 'none';
  receipt?: {
    requestId: string;
    sessionId: string;
    transactionId: string;
    amountPoisha: number;
    provider: 'stripe' | 'test_sandbox';
    isTestPayment: boolean;
    verifiedAt: string;
  };
  transactionId?: string | null;
  note: string;
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function createPromotionCheckout(params: {
  requestId: string;
  productId: string;
  packageId: string;
}): Promise<CreatePromoCheckoutResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/promotions/create-checkout', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as CreatePromoCheckoutResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to start promotion checkout.');
  }
  return data;
}

export async function verifyPromotionPayment(params: {
  requestId: string;
  sessionId: string;
  provider: 'stripe' | 'test_sandbox';
  challengeSignature?: string;
  confirmTestPayment?: boolean;
}): Promise<VerifyPromoPaymentResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/promotions/verify-payment', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as VerifyPromoPaymentResponse & { error?: string };
  if (!res.ok || !data.verified) {
    throw new Error(data.error || 'Payment verification failed.');
  }
  return data;
}

export async function checkPromotionReceiptAdmin(params: {
  requestId: string;
  sessionId?: string;
  transactionId?: string;
}): Promise<CheckPromoReceiptResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/promotions/check-receipt', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as CheckPromoReceiptResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to verify payment receipt.');
  }
  return data;
}

export async function verifyAdminApprovalGuard(params: {
  requestId: string;
  paymentStatus: string;
  sessionId?: string;
}): Promise<{ approved: boolean; paymentVerified: boolean; verifiedByReceipt: boolean; firestoreUpdated: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/promotions/admin/approve', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    approved: boolean;
    paymentVerified: boolean;
    verifiedByReceipt: boolean;
    firestoreUpdated: boolean;
    error?: string;
  };
  if (!res.ok || !data.approved) {
    throw new Error(data.error || 'Server rejected promotion approval.');
  }
  return data;
}
