import type { PaymentProviderType, PaymentStatus } from '../../../shared/types.ts';

export interface CheckoutLineItemInput {
  productId: string;
  sellerId?: string;
  name: string;
  unitPricePoisha: number;
  quantity: number;
}

export interface CreateCheckoutInput {
  orderId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  shippingCity?: string;
  shippingAddressLine?: string;
  shippingCountry?: string;
  items: CheckoutLineItemInput[];
  subtotalPoisha: number;
  shippingFeePoisha: number;
  discountPoisha: number;
  taxPoisha: number;
  totalPoisha: number;
  currency: 'BDT';
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl?: string;
}

export interface CreateCheckoutResult {
  configured: boolean;
  sandboxFallback?: boolean;
  provider: PaymentProviderType;
  sessionId?: string;
  transactionId?: string;
  checkoutUrl?: string;
  code?: string;
  message?: string;
}

export interface VerifiedSessionResult {
  configured: boolean;
  paid: boolean;
  sandboxFallback?: boolean;
  provider: PaymentProviderType;
  sessionId: string;
  transactionId?: string;
  orderId?: string;
  customerId?: string;
  amountTotalPoisha?: number;
  currency?: string;
  paymentStatus: PaymentStatus;
  message?: string;
}

export interface VerifiedWebhookEvent {
  eventId: string;
  eventType: string;
  provider: PaymentProviderType;
  orderId?: string;
  customerId?: string;
  sessionId?: string;
  transactionId?: string;
  amountTotalPoisha?: number;
  currency?: string;
  paymentStatus: 'successful' | 'failed' | 'cancelled' | 'ignored';
}

export interface RefundPaymentResult {
  configured: boolean;
  refunded: boolean;
  provider: PaymentProviderType;
  refundId?: string;
  amountPoisha?: number;
  status: string;
  message?: string;
}

export interface PaymentGateway {
  readonly providerName: PaymentProviderType;
  isConfigured(): boolean;
  createCheckoutSession(input: CreateCheckoutInput): Promise<CreateCheckoutResult>;
  verifySession(sessionId: string, extra?: Record<string, string>): Promise<VerifiedSessionResult>;
  verifyWebhook(rawBody: Buffer, signatureHeader: string): VerifiedWebhookEvent;
  refundPayment(transactionId: string, amountPoisha?: number): Promise<RefundPaymentResult>;
}
