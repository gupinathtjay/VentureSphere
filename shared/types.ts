export type UserRole = 'customer' | 'seller' | 'entrepreneur' | 'investor' | 'admin';

export type PublicRole = 'customer' | 'seller' | 'entrepreneur' | 'investor';

export type AccountStatus = 'active' | 'suspended' | 'pending';

export type ProductStatus = 'active' | 'draft' | 'out_of_stock' | 'suspended';

export type ProductSourceType = 'manual' | 'url_import';

export type PaymentProviderType = 'stripe' | 'sslcommerz' | 'bkash';

export type PaymentStatus =
  | 'pending'
  | 'processing'
  | 'successful'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type StartupStage = 'Idea' | 'MVP' | 'Pre-Seed' | 'Seed' | 'Series A' | 'Growth';

export type FundingStatus = 'Bootstrapped' | 'Raising' | 'Committed' | 'Closed';

export type StartupStatus = 'active' | 'draft' | 'suspended';

export type InterestStatus = 'pending' | 'reviewing' | 'accepted' | 'declined';

export type NotificationType = 'order' | 'message' | 'product' | 'startup_interest' | 'account' | 'promotion';

export type PromotionRequestStatus =
  | 'pending_payment'
  | 'payment_verification'
  | 'pending_admin_approval'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'removed';

export type PromotionPaymentStatus =
  | 'pending'
  | 'payment_verification'
  | 'verified'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  profileImage?: string;
  role: UserRole;
  emailVerified: boolean;
  accountStatus: AccountStatus;
  bio?: string;
  company?: string;
  storeName?: string;
  storeDescription?: string;
  businessInterests?: string[];
  location?: string;
  phone?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PublicProfile {
  uid: string;
  fullName: string;
  role: UserRole;
  profileImage?: string;
  headline?: string;
  bio?: string;
  company?: string;
  storeName?: string;
  storeDescription?: string;
  location?: string;
  focusIndustries?: string[];
  businessInterests?: string[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ProductSpecification {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  sellerId: string;
  sellerName: string;
  name: string;
  description: string;
  category: string;
  /** Stored in integer poisha when currency === 'BDT' (100 poisha = ৳ 1) */
  price: number;
  currency: string;
  stock: number;
  images: string[];
  brand?: string;
  sku?: string;
  shippingInfo?: string;
  specifications?: ProductSpecification[];
  sourceUrl?: string;
  sourceType?: ProductSourceType;
  status: ProductStatus;
  rating?: number;
  reviewCount?: number;
  isSample: boolean;
  publishedAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface CartItem {
  productId: string;
  sellerId: string;
  sellerName: string;
  name: string;
  /** Stored in integer poisha when currency === 'BDT' */
  price: number;
  currency?: string;
  quantity: number;
  image?: string;
}

export interface Cart {
  userId: string;
  items: CartItem[];
  updatedAt: unknown;
}

export interface Wishlist {
  userId: string;
  productIds: string[];
  updatedAt: unknown;
}

export interface ShippingAddress {
  fullName: string;
  phone?: string;
  line1: string;
  city: string;
  country: string;
  postalCode: string;
}

export interface OrderItem {
  productId: string;
  sellerId: string;
  sellerName: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  image?: string;
}

export interface Order {
  id: string;
  userId?: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  shippingAddress: ShippingAddress;
  sellerIds: string[];
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  discount?: number;
  tax?: number;
  total: number;
  currency: string;
  paymentProvider: PaymentProviderType;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  stripeSessionId?: string;
  transactionId?: string;
  verifiedAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  customerId: string;
  provider: PaymentProviderType;
  providerSessionId?: string;
  transactionId?: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  verifiedAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Startup {
  id: string;
  founderId: string;
  founderName: string;
  name: string;
  logoUrl?: string;
  coverImage?: string;
  shortDescription: string;
  fullDescription: string;
  industry: string;
  businessStage: StartupStage;
  fundingTarget: number;
  fundingRaised: number;
  currency?: string;
  fundingStatus: FundingStatus;
  businessModel: string;
  pitchSummary: string;
  status: StartupStatus;
  viewCount: number;
  savedCount: number;
  interestCount: number;
  isSample: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface StartupPrivateDoc {
  id: string;
  startupId: string;
  founderId: string;
  title: string;
  docType: 'Pitch Deck' | 'Financial Model' | 'Cap Table' | 'Due Diligence';
  url: string;
  notes?: string;
  createdAt: unknown;
}

export interface InvestorInterest {
  id: string;
  investorId: string;
  investorName: string;
  startupId: string;
  startupName: string;
  founderId: string;
  amountRange: string;
  message: string;
  status: InterestStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Conversation {
  id: string;
  participantIds: string[];
  participantNames: Record<string, string>;
  participantRoles: Record<string, string>;
  contextLabel?: string;
  lastMessage: string;
  lastSenderId?: string;
  unreadCounts: Record<string, number>;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  readBy: string[];
  createdAt: unknown;
}

export interface NotificationItem {
  id: string;
  userId: string;
  actorId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  read: boolean;
  createdAt: unknown;
}

export interface ContactInquiry {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'new' | 'reviewed' | 'resolved';
  createdAt: unknown;
}

export interface PlatformSettings {
  id: string;
  currency?: string;
  shippingFeeFlat: number;
  freeShippingThreshold: number;
  taxPercent?: number;
  platformFeePercent: number;
  maintenanceMode: boolean;
  stripeEnabled?: boolean;
  sslcommerzEnabled?: boolean;
  bkashEnabled?: boolean;
  updatedAt: unknown;
}

export interface ImportedProductMetadata {
  extracted?: boolean;
  partial: boolean;
  sourceUrl: string;
  name?: string;
  title?: string;
  description?: string;
  imageUrl?: string;
  images?: string[];
  brand?: string;
  category?: string;
  sku?: string;
  specifications?: ProductSpecification[];
  referencePriceNote?: string;
  warnings?: string[];
  message?: string;
}

export interface PromotionPackage {
  id: string;
  name: string;
  description: string;
  durationDays: number;
  /** Stored in integer poisha (BDT, 100 poisha = ৳ 1) */
  amountPoisha: number;
  priorityHint?: string;
}

export interface FeaturedProduct {
  id: string;
  productId: string;
  sellerId: string;
  sellerName: string;
  adminId: string;
  requestId?: string;
  productName: string;
  productDescription: string;
  productCategory: string;
  productPrice: number;
  productCurrency: string;
  productImage: string;
  productRating?: number;
  displayOrder: number;
  promotionStart: unknown;
  promotionEnd: unknown;
  isActive: boolean;
  viewCount: number;
  clickCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PromotionRequest {
  id: string;
  sellerId: string;
  sellerName: string;
  productId: string;
  productName: string;
  productImage?: string;
  productPrice: number;
  packageId: string;
  packageName: string;
  durationDays: number;
  /** Stored in integer poisha (BDT) */
  amount: number;
  currency: string;
  paymentStatus: PromotionPaymentStatus;
  approvalStatus: PromotionRequestStatus;
  rejectionReason?: string;
  transactionId?: string;
  paymentSessionId?: string;
  paymentProvider?: PaymentProviderType | 'test_sandbox';
  isTestPayment?: boolean;
  paidAt?: unknown;
  reviewedBy?: string;
  reviewedAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PromotionPayment {
  id: string;
  requestId: string;
  sellerId: string;
  sellerName: string;
  productId: string;
  productName: string;
  packageId: string;
  /** Stored in integer poisha (BDT) */
  amount: number;
  currency: string;
  transactionId: string;
  providerSessionId?: string;
  paymentMethod: PaymentProviderType | 'test_sandbox';
  verificationStatus: PromotionPaymentStatus;
  isTestPayment: boolean;
  verifiedAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'gupinath.eh@gmail.com';
