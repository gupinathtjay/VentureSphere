import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { formatBdtFromPoisha, normalizeToPoisha, takaToPoisha } from '../../shared/currency.ts';
import { isFeaturedProductCurrentlyActive } from '../../shared/promotions.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  type AccountStatus,
  type Cart,
  type CartItem,
  type ChatMessage,
  type ContactInquiry,
  type Conversation,
  type FeaturedProduct,
  type InvestorInterest,
  type NotificationItem,
  type NotificationType,
  type Order,
  type OrderItem,
  type OrderStatus,
  type PaymentProviderType,
  type PaymentRecord,
  type PlatformSettings,
  type Product,
  type ProductSourceType,
  type ProductSpecification,
  type ProductStatus,
  type PromotionPackage,
  type PromotionPayment,
  type PromotionRequest,
  type PromotionRequestStatus,
  type PublicProfile,
  type PublicRole,
  type ShippingAddress,
  type Startup,
  type StartupPrivateDoc,
  type StartupStatus,
  type UserProfile,
  type UserRole,
  type Wishlist,
} from '../../shared/types.ts';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';

function stripUndefined<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        clean[k] = stripUndefined(v);
      }
    }
    return clean as T;
  }
  return value;
}

function generateId(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export function getConversationId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

// ============================================================================
// USERS & PUBLIC PROFILES
// ============================================================================

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createInitialUserProfile(params: {
  uid: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
  role: PublicRole | 'admin';
  profileImage?: string;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  const effectiveRole: UserRole =
    params.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && params.emailVerified
      ? 'admin'
      : params.role === 'admin'
        ? 'customer'
        : params.role;

  const userPayload = {
    uid: params.uid,
    fullName: params.fullName.slice(0, 120) || 'VentureSphere Member',
    email: params.email.slice(0, 160),
    profileImage: (params.profileImage || '').slice(0, 800),
    role: effectiveRole,
    emailVerified: params.emailVerified,
    accountStatus: 'active' as AccountStatus,
    bio: '',
    company: '',
    location: '',
    phone: '',
    storeName: '',
    storeDescription: '',
    businessInterests: [] as string[],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const publicPayload = {
    uid: params.uid,
    fullName: userPayload.fullName,
    role: effectiveRole,
    profileImage: userPayload.profileImage,
    headline: '',
    bio: '',
    company: '',
    location: '',
    storeName: '',
    storeDescription: '',
    focusIndustries: [] as string[],
    businessInterests: [] as string[],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', params.uid), userPayload);
    batch.set(doc(db, 'publicProfiles', params.uid), publicPayload);
    if (effectiveRole === 'admin') {
      batch.set(doc(db, 'admins', params.uid), {
        uid: params.uid,
        email: params.email.slice(0, 160),
        grantedBy: params.uid,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    const created = await getDoc(doc(db, 'users', params.uid));
    return created.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncEmailVerifiedFlag(uid: string, verified: boolean): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      emailVerified: verified,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateMyProfile(
  uid: string,
  updates: {
    fullName: string;
    profileImage?: string;
    bio?: string;
    company?: string;
    location?: string;
    phone?: string;
    storeName?: string;
    storeDescription?: string;
    headline?: string;
    focusIndustries?: string[];
    businessInterests?: string[];
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      fullName: updates.fullName.slice(0, 120),
      profileImage: (updates.profileImage ?? '').slice(0, 800),
      bio: (updates.bio ?? '').slice(0, 600),
      company: (updates.company ?? '').slice(0, 120),
      location: (updates.location ?? '').slice(0, 120),
      phone: (updates.phone ?? '').slice(0, 40),
      storeName: (updates.storeName ?? '').slice(0, 120),
      storeDescription: (updates.storeDescription ?? '').slice(0, 600),
      businessInterests: (updates.businessInterests ?? []).slice(0, 10),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'publicProfiles', uid), {
      fullName: updates.fullName.slice(0, 120),
      profileImage: (updates.profileImage ?? '').slice(0, 800),
      headline: (updates.headline ?? '').slice(0, 160),
      bio: (updates.bio ?? '').slice(0, 600),
      company: (updates.company ?? '').slice(0, 120),
      location: (updates.location ?? '').slice(0, 120),
      storeName: (updates.storeName ?? '').slice(0, 120),
      storeDescription: (updates.storeDescription ?? '').slice(0, 600),
      focusIndustries: (updates.focusIndustries ?? []).slice(0, 10),
      businessInterests: (updates.businessInterests ?? []).slice(0, 10),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribePublicProfiles(
  callback: (profiles: PublicProfile[]) => void,
  roleFilter?: UserRole,
): Unsubscribe {
  const colRef = collection(db, 'publicProfiles');
  const q = roleFilter ? query(colRef, where('role', '==', roleFilter)) : query(colRef, limit(100));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => d.data() as PublicProfile));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'publicProfiles'),
  );
}

export async function getPublicProfile(uid: string): Promise<PublicProfile | null> {
  const path = `publicProfiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', uid));
    return snap.exists() ? (snap.data() as PublicProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeAllUsersAdmin(callback: (users: UserProfile[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'users'), orderBy('createdAt', 'desc')),
    (snap) => callback(snap.docs.map((d) => d.data() as UserProfile)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'users'),
  );
}

export async function adminUpdateUserAccount(
  adminUid: string,
  targetUser: UserProfile,
  updates: { role?: UserRole; accountStatus?: AccountStatus },
): Promise<void> {
  const path = `users/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    const nextRole = updates.role ?? targetUser.role;
    const nextStatus = updates.accountStatus ?? targetUser.accountStatus;
    batch.update(doc(db, 'users', targetUser.uid), {
      role: nextRole,
      accountStatus: nextStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'publicProfiles', targetUser.uid), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    if (updates.role === 'admin') {
      batch.set(doc(db, 'admins', targetUser.uid), {
        uid: targetUser.uid,
        email: targetUser.email,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    } else if (updates.role && targetUser.role === 'admin' && targetUser.uid !== adminUid) {
      batch.delete(doc(db, 'admins', targetUser.uid));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ============================================================================
// PRODUCTS (MARKETPLACE)
// ============================================================================

export function subscribeActiveProducts(callback: (products: Product[]) => void): Unsubscribe {
  const q = query(collection(db, 'products'), where('status', '==', 'active'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as Product)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
  );
}

export function subscribeSellerProducts(sellerId: string, callback: (products: Product[]) => void): Unsubscribe {
  const q = query(collection(db, 'products'), where('sellerId', '==', sellerId), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as Product)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
  );
}

export function subscribeAllProductsAdmin(callback: (products: Product[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'products'), orderBy('createdAt', 'desc')),
    (snap) => callback(snap.docs.map((d) => d.data() as Product)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
  );
}

export async function getProductById(productId: string): Promise<Product | null> {
  const path = `products/${productId}`;
  try {
    const snap = await getDoc(doc(db, 'products', productId));
    return snap.exists() ? (snap.data() as Product) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createProduct(input: {
  sellerId: string;
  sellerName: string;
  name: string;
  description: string;
  category: string;
  price: number; // integer poisha (BDT)
  stock: number;
  images: string[];
  brand?: string;
  sku?: string;
  shippingInfo?: string;
  specifications?: ProductSpecification[];
  sourceUrl?: string;
  sourceType?: ProductSourceType;
  status: ProductStatus;
}): Promise<string> {
  const id = generateId('prod');
  const path = `products/${id}`;
  try {
    await setDoc(doc(db, 'products', id), {
      id,
      sellerId: input.sellerId,
      sellerName: input.sellerName.slice(0, 120),
      name: input.name.slice(0, 140),
      description: input.description.slice(0, 3000),
      category: input.category.slice(0, 80),
      price: Math.max(0, Math.round(Number(input.price))),
      currency: 'BDT',
      stock: Math.max(0, Math.floor(Number(input.stock))),
      images: input.images.slice(0, 6).map((img) => img.slice(0, 800)),
      brand: (input.brand || '').slice(0, 120),
      sku: (input.sku || '').slice(0, 80),
      shippingInfo: (input.shippingInfo || '').slice(0, 400),
      specifications: (input.specifications || []).slice(0, 20),
      sourceUrl: (input.sourceUrl || '').slice(0, 800),
      sourceType: input.sourceType || 'manual',
      status: input.status,
      isSample: false,
      ...(input.status === 'active' ? { publishedAt: serverTimestamp() } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProduct(
  productId: string,
  updates: Partial<
    Pick<
      Product,
      | 'name'
      | 'description'
      | 'category'
      | 'price'
      | 'currency'
      | 'stock'
      | 'images'
      | 'brand'
      | 'sku'
      | 'shippingInfo'
      | 'specifications'
      | 'sourceUrl'
      | 'sourceType'
      | 'status'
    >
  >,
): Promise<void> {
  const path = `products/${productId}`;
  try {
    const cleanUpdates: Record<string, unknown> = {
      ...updates,
      currency: 'BDT',
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.price === 'number') {
      cleanUpdates.price = Math.max(0, Math.round(updates.price));
    }
    if (updates.status === 'active') {
      cleanUpdates.publishedAt = serverTimestamp();
    }
    await updateDoc(doc(db, 'products', productId), cleanUpdates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ============================================================================
// CARTS & WISHLISTS
// ============================================================================

export function subscribeCart(uid: string, callback: (items: CartItem[]) => void): Unsubscribe {
  const path = `carts/${uid}`;
  return onSnapshot(
    doc(db, 'carts', uid),
    (snap) => {
      if (!snap.exists()) {
        callback([]);
      } else {
        const data = snap.data() as Cart;
        callback(data.items || []);
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, path),
  );
}

export async function saveCart(uid: string, items: CartItem[]): Promise<void> {
  const path = `carts/${uid}`;
  try {
    await setDoc(doc(db, 'carts', uid), {
      userId: uid,
      items: items.slice(0, 50),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeWishlist(uid: string, callback: (productIds: string[]) => void): Unsubscribe {
  const path = `wishlists/${uid}`;
  return onSnapshot(
    doc(db, 'wishlists', uid),
    (snap) => {
      if (!snap.exists()) {
        callback([]);
      } else {
        const data = snap.data() as Wishlist;
        callback(data.productIds || []);
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, path),
  );
}

export async function saveWishlist(uid: string, productIds: string[]): Promise<void> {
  const path = `wishlists/${uid}`;
  try {
    await setDoc(doc(db, 'wishlists', uid), {
      userId: uid,
      productIds: productIds.slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ============================================================================
// ORDERS & PAYMENTS
// ============================================================================

export async function createPendingOrder(params: {
  customerId: string;
  customerName: string;
  customerEmail: string;
  shippingAddress: ShippingAddress;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  discount?: number;
  tax?: number;
  total: number;
  paymentProvider: PaymentProviderType;
}): Promise<string> {
  const orderId = generateId('ord');
  const path = `orders/${orderId}`;
  const activeUid = auth.currentUser?.uid || params.customerId;
  const sellerIds = Array.from(new Set(params.items.map((i) => i.sellerId).filter(Boolean)));
  const safeInt = (value: number | undefined): number => {
    const n = Number(value ?? 0);
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  };

  const orderPayload = stripUndefined({
    id: orderId,
    userId: activeUid,
    customerId: activeUid,
    customerName: params.customerName.trim().slice(0, 120) || 'VentureSphere Customer',
    customerEmail: params.customerEmail.trim().slice(0, 160),
    shippingAddress: {
      fullName: params.shippingAddress.fullName.trim(),
      phone: params.shippingAddress.phone?.trim() || '',
      line1: params.shippingAddress.line1.trim(),
      city: params.shippingAddress.city.trim(),
      country: params.shippingAddress.country.trim(),
      postalCode: params.shippingAddress.postalCode.trim(),
    },
    sellerIds,
    items: params.items.map((item) => ({
      productId: item.productId,
      sellerId: item.sellerId,
      sellerName: item.sellerName,
      name: item.name,
      unitPrice: safeInt(item.unitPrice),
      quantity: Math.max(1, Math.floor(Number(item.quantity || 1))),
      lineTotal: safeInt(item.lineTotal),
      image: item.image || '',
    })),
    subtotal: safeInt(params.subtotal),
    shippingFee: safeInt(params.shippingFee),
    discount: safeInt(params.discount),
    tax: safeInt(params.tax),
    total: safeInt(params.total),
    currency: 'BDT',
    paymentProvider: params.paymentProvider,
    paymentStatus: 'pending' as const,
    orderStatus: 'pending' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'orders', orderId), orderPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  // Notify involved sellers (best-effort so notification rules never fail an already created order)
  for (const sellerId of sellerIds) {
    if (sellerId !== activeUid) {
      try {
        await createNotification({
          userId: sellerId,
          actorId: activeUid,
          type: 'order',
          title: 'New Customer Order Received',
          body: `${params.customerName} placed order ${orderId} (${formatBdtFromPoisha(params.total)}).`,
          link: '/dashboard/seller/orders',
        });
      } catch (notifErr) {
        console.warn('Order created, but seller notification skipped:', notifErr);
      }
    }
  }

  return orderId;
}

export async function attachOrderPaymentSession(
  orderId: string,
  sessionId: string,
  transactionId?: string,
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(
      doc(db, 'orders', orderId),
      stripUndefined({
        stripeSessionId: sessionId,
        ...(transactionId ? { transactionId } : {}),
        paymentStatus: 'processing',
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export const attachOrderStripeSession = attachOrderPaymentSession;

export async function cancelPendingOrder(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      orderStatus: 'cancelled',
      paymentStatus: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateSellerOrderStatus(
  order: Order,
  actorId: string,
  nextStatus: OrderStatus,
): Promise<void> {
  const path = `orders/${order.id}`;
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      orderStatus: nextStatus,
      updatedAt: serverTimestamp(),
    });
    if (order.customerId !== actorId) {
      await createNotification({
        userId: order.customerId,
        actorId,
        type: 'order',
        title: `Order ${order.id} Updated`,
        body: `Your order status changed to ${nextStatus}.`,
        link: '/dashboard/customer/orders',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeCustomerOrders(customerId: string, callback: (orders: Order[]) => void): Unsubscribe {
  const q = query(collection(db, 'orders'), where('customerId', '==', customerId), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as Order)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
  );
}

export function subscribeSellerOrders(sellerId: string, callback: (orders: Order[]) => void): Unsubscribe {
  const q = query(
    collection(db, 'orders'),
    where('sellerIds', 'array-contains', sellerId),
    orderBy('createdAt', 'desc'),
  );
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as Order)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
  );
}

export function subscribeAllOrdersAdmin(callback: (orders: Order[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
    (snap) => callback(snap.docs.map((d) => d.data() as Order)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
  );
}

export function subscribeAllPaymentsAdmin(callback: (payments: PaymentRecord[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'payments'), orderBy('createdAt', 'desc')),
    (snap) => callback(snap.docs.map((d) => d.data() as PaymentRecord)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'payments'),
  );
}

// ============================================================================
// STARTUPS, PRIVATE DOCS, SAVED STARTUPS & INVESTOR INTERESTS
// ============================================================================

export function subscribeActiveStartups(callback: (startups: Startup[]) => void): Unsubscribe {
  const q = query(collection(db, 'startups'), where('status', '==', 'active'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as Startup)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'startups'),
  );
}

export function subscribeFounderStartups(founderId: string, callback: (startups: Startup[]) => void): Unsubscribe {
  const q = query(collection(db, 'startups'), where('founderId', '==', founderId), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as Startup)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'startups'),
  );
}

export function subscribeAllStartupsAdmin(callback: (startups: Startup[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'startups'), orderBy('createdAt', 'desc')),
    (snap) => callback(snap.docs.map((d) => d.data() as Startup)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'startups'),
  );
}

export async function getStartupById(startupId: string): Promise<Startup | null> {
  const path = `startups/${startupId}`;
  try {
    const snap = await getDoc(doc(db, 'startups', startupId));
    return snap.exists() ? (snap.data() as Startup) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function incrementStartupView(startup: Startup): Promise<void> {
  const path = `startups/${startup.id}`;
  try {
    await updateDoc(doc(db, 'startups', startup.id), {
      viewCount: Number(startup.viewCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical metric increment
  }
}

export async function createStartup(input: {
  founderId: string;
  founderName: string;
  name: string;
  logoUrl?: string;
  coverImage?: string;
  shortDescription: string;
  fullDescription: string;
  industry: string;
  businessStage: Startup['businessStage'];
  fundingTarget: number;
  fundingRaised: number;
  fundingStatus: Startup['fundingStatus'];
  businessModel: string;
  pitchSummary: string;
  status: StartupStatus;
}): Promise<string> {
  const id = generateId('stp');
  const path = `startups/${id}`;
  try {
    await setDoc(doc(db, 'startups', id), {
      id,
      founderId: input.founderId,
      founderName: input.founderName.slice(0, 120),
      name: input.name.slice(0, 140),
      logoUrl: (input.logoUrl || '').slice(0, 800),
      coverImage: (input.coverImage || '').slice(0, 800),
      shortDescription: input.shortDescription.slice(0, 320),
      fullDescription: input.fullDescription.slice(0, 4000),
      industry: input.industry.slice(0, 80),
      businessStage: input.businessStage,
      fundingTarget: Math.max(0, Math.round(Number(input.fundingTarget))),
      fundingRaised: Math.max(0, Math.round(Number(input.fundingRaised))),
      currency: 'BDT',
      fundingStatus: input.fundingStatus,
      businessModel: input.businessModel.slice(0, 1000),
      pitchSummary: input.pitchSummary.slice(0, 2000),
      status: input.status,
      viewCount: 0,
      savedCount: 0,
      interestCount: 0,
      isSample: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateStartup(
  startupId: string,
  updates: Partial<
    Pick<
      Startup,
      | 'name'
      | 'logoUrl'
      | 'coverImage'
      | 'shortDescription'
      | 'fullDescription'
      | 'industry'
      | 'businessStage'
      | 'fundingTarget'
      | 'fundingRaised'
      | 'fundingStatus'
      | 'businessModel'
      | 'pitchSummary'
      | 'status'
    >
  >,
): Promise<void> {
  const path = `startups/${startupId}`;
  try {
    await updateDoc(doc(db, 'startups', startupId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStartup(startupId: string): Promise<void> {
  const path = `startups/${startupId}`;
  try {
    await deleteDoc(doc(db, 'startups', startupId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listStartupPrivateDocs(startupId: string): Promise<StartupPrivateDoc[]> {
  const path = `startups/${startupId}/privateDocs`;
  try {
    const snap = await getDocs(query(collection(db, 'startups', startupId, 'privateDocs'), orderBy('createdAt', 'desc')));
    return snap.docs.map((d) => d.data() as StartupPrivateDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addStartupPrivateDoc(input: {
  startupId: string;
  founderId: string;
  title: string;
  docType: StartupPrivateDoc['docType'];
  url: string;
  notes?: string;
}): Promise<void> {
  const id = generateId('doc');
  const path = `startups/${input.startupId}/privateDocs/${id}`;
  try {
    await setDoc(doc(db, 'startups', input.startupId, 'privateDocs', id), {
      id,
      startupId: input.startupId,
      founderId: input.founderId,
      title: input.title.slice(0, 160),
      docType: input.docType,
      url: input.url.slice(0, 600),
      notes: (input.notes || '').slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteStartupPrivateDoc(startupId: string, docId: string): Promise<void> {
  const path = `startups/${startupId}/privateDocs/${docId}`;
  try {
    await deleteDoc(doc(db, 'startups', startupId, 'privateDocs', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function grantInvestorDocAccess(startupId: string, investorId: string, founderId: string): Promise<void> {
  const path = `startups/${startupId}/docAccess/${investorId}`;
  try {
    await setDoc(doc(db, 'startups', startupId, 'docAccess', investorId), {
      investorId,
      startupId,
      grantedBy: founderId,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeSavedStartups(investorId: string, callback: (startupIds: string[]) => void): Unsubscribe {
  const q = query(collection(db, 'savedStartups'), where('investorId', '==', investorId));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => String(d.data().startupId))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'savedStartups'),
  );
}

export async function toggleSaveStartup(investorId: string, startup: Startup, currentlySaved: boolean): Promise<boolean> {
  const saveId = `${investorId}_${startup.id}`;
  const path = `savedStartups/${saveId}`;
  try {
    if (currentlySaved) {
      await deleteDoc(doc(db, 'savedStartups', saveId));
      if (startup.savedCount > 0) {
        await updateDoc(doc(db, 'startups', startup.id), {
          savedCount: startup.savedCount - 1,
          updatedAt: serverTimestamp(),
        });
      }
      return false;
    } else {
      await setDoc(doc(db, 'savedStartups', saveId), {
        id: saveId,
        investorId,
        startupId: startup.id,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'startups', startup.id), {
        savedCount: Number(startup.savedCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function expressInvestorInterest(input: {
  investorId: string;
  investorName: string;
  startup: Startup;
  amountRange: string;
  message: string;
}): Promise<void> {
  const id = generateId('int');
  const path = `investorInterests/${id}`;
  try {
    await setDoc(doc(db, 'investorInterests', id), {
      id,
      investorId: input.investorId,
      investorName: input.investorName.slice(0, 120),
      startupId: input.startup.id,
      startupName: input.startup.name.slice(0, 140),
      founderId: input.startup.founderId,
      amountRange: input.amountRange.slice(0, 80),
      message: input.message.slice(0, 1500),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'startups', input.startup.id), {
      interestCount: Number(input.startup.interestCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });

    if (input.startup.founderId !== input.investorId) {
      await createNotification({
        userId: input.startup.founderId,
        actorId: input.investorId,
        type: 'startup_interest',
        title: `New Investor Interest in ${input.startup.name}`,
        body: `${input.investorName} expressed interest (${input.amountRange}).`,
        link: '/dashboard/entrepreneur/interests',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeInvestorInterests(investorId: string, callback: (items: InvestorInterest[]) => void): Unsubscribe {
  const q = query(
    collection(db, 'investorInterests'),
    where('investorId', '==', investorId),
    orderBy('createdAt', 'desc'),
  );
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as InvestorInterest)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'investorInterests'),
  );
}

export function subscribeFounderInterests(founderId: string, callback: (items: InvestorInterest[]) => void): Unsubscribe {
  const q = query(
    collection(db, 'investorInterests'),
    where('founderId', '==', founderId),
    orderBy('createdAt', 'desc'),
  );
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as InvestorInterest)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'investorInterests'),
  );
}

export async function updateInterestStatus(
  interest: InvestorInterest,
  actorId: string,
  status: InvestorInterest['status'],
): Promise<void> {
  const path = `investorInterests/${interest.id}`;
  try {
    await updateDoc(doc(db, 'investorInterests', interest.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (status === 'accepted') {
      await grantInvestorDocAccess(interest.startupId, interest.investorId, actorId);
    }
    await createNotification({
      userId: interest.investorId,
      actorId,
      type: 'startup_interest',
      title: `${interest.startupName} Interest ${status}`,
      body: `Founder updated your investment inquiry status to ${status}.`,
      link: '/dashboard/investor/interests',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ============================================================================
// MESSAGING & NOTIFICATIONS
// ============================================================================

export async function getOrCreateConversation(params: {
  myUid: string;
  myName: string;
  myRole: UserRole;
  otherUid: string;
  otherName: string;
  otherRole: UserRole;
  contextLabel?: string;
}): Promise<string> {
  const convId = getConversationId(params.myUid, params.otherUid);
  const path = `conversations/${convId}`;
  try {
    const convRef = doc(db, 'conversations', convId);
    const snap = await getDoc(convRef);
    if (!snap.exists()) {
      await setDoc(convRef, {
        id: convId,
        participantIds: [params.myUid, params.otherUid].sort(),
        participantNames: {
          [params.myUid]: params.myName.slice(0, 120),
          [params.otherUid]: params.otherName.slice(0, 120),
        },
        participantRoles: {
          [params.myUid]: params.myRole,
          [params.otherUid]: params.otherRole,
        },
        contextLabel: (params.contextLabel || 'Direct Conversation').slice(0, 160),
        lastMessage: 'Conversation started',
        lastSenderId: params.myUid,
        unreadCounts: {
          [params.myUid]: 0,
          [params.otherUid]: 0,
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return convId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeMyConversations(uid: string, callback: (convs: Conversation[]) => void): Unsubscribe {
  const q = query(
    collection(db, 'conversations'),
    where('participantIds', 'array-contains', uid),
    orderBy('updatedAt', 'desc'),
  );
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as Conversation)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'conversations'),
  );
}

export function subscribeMessages(conversationId: string, callback: (messages: ChatMessage[]) => void): Unsubscribe {
  const path = `conversations/${conversationId}/messages`;
  const q = query(collection(db, 'conversations', conversationId, 'messages'), orderBy('createdAt', 'asc'));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as ChatMessage)),
    (err) => handleFirestoreError(err, OperationType.LIST, path),
  );
}

export async function sendMessage(params: {
  conversation: Conversation;
  senderId: string;
  senderName: string;
  text: string;
}): Promise<void> {
  const msgId = generateId('msg');
  const path = `conversations/${params.conversation.id}/messages/${msgId}`;
  const trimmed = params.text.trim().slice(0, 2000);
  if (!trimmed) return;

  const recipientId = params.conversation.participantIds.find((id) => id !== params.senderId);
  const nextUnread = { ...(params.conversation.unreadCounts || {}) };
  if (recipientId) {
    nextUnread[recipientId] = Number(nextUnread[recipientId] || 0) + 1;
  }
  nextUnread[params.senderId] = 0;

  try {
    await setDoc(doc(db, 'conversations', params.conversation.id, 'messages', msgId), {
      id: msgId,
      conversationId: params.conversation.id,
      senderId: params.senderId,
      senderName: params.senderName.slice(0, 120),
      text: trimmed,
      readBy: [params.senderId],
      createdAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'conversations', params.conversation.id), {
      lastMessage: trimmed.slice(0, 500),
      lastSenderId: params.senderId,
      unreadCounts: nextUnread,
      updatedAt: serverTimestamp(),
    });

    if (recipientId) {
      await createNotification({
        userId: recipientId,
        actorId: params.senderId,
        type: 'message',
        title: `New message from ${params.senderName}`,
        body: trimmed.slice(0, 140),
        link: '/messages',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markConversationRead(conversation: Conversation, myUid: string): Promise<void> {
  const currentUnread = Number(conversation.unreadCounts?.[myUid] || 0);
  if (currentUnread === 0) return;
  try {
    await updateDoc(doc(db, 'conversations', conversation.id), {
      unreadCounts: {
        ...(conversation.unreadCounts || {}),
        [myUid]: 0,
      },
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Silent guard on read sync
  }
}

export async function createNotification(input: {
  userId: string;
  actorId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
}): Promise<void> {
  const id = generateId('ntf');
  const path = `notifications/${id}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      userId: input.userId,
      actorId: input.actorId,
      type: input.type,
      title: input.title.slice(0, 140),
      body: input.body.slice(0, 500),
      link: (input.link || '/notifications').slice(0, 240),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeMyNotifications(uid: string, callback: (items: NotificationItem[]) => void): Unsubscribe {
  const q = query(collection(db, 'notifications'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => d.data() as NotificationItem)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'notifications'),
  );
}

export async function markNotificationRead(id: string): Promise<void> {
  const path = `notifications/${id}`;
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(items: NotificationItem[]): Promise<void> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const item of unread) {
      batch.update(doc(db, 'notifications', item.id), { read: true });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// ============================================================================
// CONTACT INQUIRIES, PLATFORM SETTINGS & ADMIN SAMPLE SEEDER
// ============================================================================

export async function submitContactInquiry(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const id = generateId('inq');
  const path = `contactInquiries/${id}`;
  try {
    await setDoc(doc(db, 'contactInquiries', id), {
      id,
      name: input.name.slice(0, 120),
      email: input.email.slice(0, 160),
      subject: input.subject.slice(0, 160),
      message: input.message.slice(0, 3000),
      status: 'new',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeContactInquiriesAdmin(callback: (items: ContactInquiry[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'contactInquiries'), orderBy('createdAt', 'desc')),
    (snap) => callback(snap.docs.map((d) => d.data() as ContactInquiry)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'contactInquiries'),
  );
}

export async function updateInquiryStatusAdmin(inquiry: ContactInquiry, status: ContactInquiry['status']): Promise<void> {
  const path = `contactInquiries/${inquiry.id}`;
  try {
    await updateDoc(doc(db, 'contactInquiries', inquiry.id), {
      id: inquiry.id,
      name: inquiry.name,
      email: inquiry.email,
      subject: inquiry.subject,
      message: inquiry.message,
      status,
      createdAt: inquiry.createdAt,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const fallback: PlatformSettings = {
    id: 'global',
    currency: 'BDT',
    shippingFeeFlat: takaToPoisha(120),
    freeShippingThreshold: takaToPoisha(5000),
    taxPercent: 0,
    platformFeePercent: 5,
    maintenanceMode: false,
    stripeEnabled: true,
    sslcommerzEnabled: false,
    bkashEnabled: false,
    updatedAt: null,
  };
  try {
    const snap = await getDoc(doc(db, 'platformSettings', 'global'));
    if (!snap.exists()) return fallback;
    const raw = snap.data() as PlatformSettings;
    return {
      ...fallback,
      ...raw,
      currency: 'BDT',
      shippingFeeFlat: normalizeToPoisha(raw.shippingFeeFlat, raw.currency),
      freeShippingThreshold: normalizeToPoisha(raw.freeShippingThreshold, raw.currency),
      taxPercent: Number(raw.taxPercent ?? 0),
      bkashEnabled: Boolean(raw.bkashEnabled ?? false),
    };
  } catch {
    return fallback;
  }
}

export async function savePlatformSettingsAdmin(settings: Omit<PlatformSettings, 'id' | 'updatedAt'>): Promise<void> {
  const path = 'platformSettings/global';
  try {
    await setDoc(doc(db, 'platformSettings', 'global'), {
      id: 'global',
      currency: 'BDT',
      shippingFeeFlat: Math.max(0, Math.round(Number(settings.shippingFeeFlat))),
      freeShippingThreshold: Math.max(0, Math.round(Number(settings.freeShippingThreshold))),
      taxPercent: Math.max(0, Math.min(100, Number(settings.taxPercent ?? 0))),
      platformFeePercent: Number(settings.platformFeePercent),
      maintenanceMode: Boolean(settings.maintenanceMode),
      stripeEnabled: Boolean(settings.stripeEnabled ?? true),
      sslcommerzEnabled: Boolean(settings.sslcommerzEnabled ?? false),
      bkashEnabled: Boolean(settings.bkashEnabled ?? false),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function seedSampleEcosystemData(adminUid: string, adminName: string): Promise<void> {
  const batch = writeBatch(db);

  const sampleProducts = [
    {
      id: 'sample_prod_edge_node',
      sellerId: adminUid,
      sellerName: `${adminName} (Sample Catalog)`,
      name: 'Axiom Edge Compute Workstation',
      description:
        'Anodized aluminum compact developer workstation engineered for silent local inference, dual 10GbE networking, and enterprise modular expansion.',
      category: 'Hardware & Compute',
      price: takaToPoisha(125000),
      currency: 'BDT',
      stock: 18,
      images: ['/src/assets/images/product_hardware_node_1795940888887.jpg'],
      brand: 'Axiom Compute',
      sku: 'AXM-EDGE-01',
      shippingInfo: 'Dhaka express 24h delivery; 2-4 business days nationwide across Bangladesh.',
      sourceType: 'manual' as ProductSourceType,
      status: 'active',
      isSample: true,
    },
    {
      id: 'sample_prod_studio_audio',
      sellerId: adminUid,
      sellerName: `${adminName} (Sample Catalog)`,
      name: 'Kinetix Reference Studio Headphones & DAC',
      description:
        'Planar magnetic wireless studio reference headphones paired with a machined gunmetal desktop DAC amplifier for executive hybrid workspaces.',
      category: 'Audio & Studio',
      price: takaToPoisha(18500),
      currency: 'BDT',
      stock: 32,
      images: ['/src/assets/images/product_audio_studio_1795940889474.jpg'],
      brand: 'Kinetix Audio',
      sku: 'KNT-REF-204',
      shippingInfo: 'Insured courier shipping across all 64 districts.',
      sourceType: 'manual' as ProductSourceType,
      status: 'active',
      isSample: true,
    },
    {
      id: 'sample_prod_desk_system',
      sellerId: adminUid,
      sellerName: `${adminName} (Sample Catalog)`,
      name: 'Monolith Walnut & Carbon Desk Dock',
      description:
        'Hand-finished walnut and matte carbon-fiber executive desk organizer with precision milled solid brass tray and watch cradle.',
      category: 'Workspace & Design',
      price: takaToPoisha(6500),
      currency: 'BDT',
      stock: 45,
      images: ['/src/assets/images/product_desk_system_1795940890249.jpg'],
      brand: 'Monolith Studio',
      sku: 'MNL-DSK-09',
      shippingInfo: 'Standard courier delivery in 2-3 business days.',
      sourceType: 'manual' as ProductSourceType,
      status: 'active',
      isSample: true,
    },
  ];

  const sampleStartups = [
    {
      id: 'sample_stp_voltgrid',
      founderId: adminUid,
      founderName: `${adminName} (Sample Venture)`,
      name: 'VoltGrid Solid-State Storage',
      logoUrl: '',
      coverImage: '/src/assets/images/startup_cleantech_showcase_1795940890617.jpg',
      shortDescription:
        'Modular solid-state microgrid energy storage units engineered for commercial data centers and cold-chain logistics hubs in Bangladesh.',
      fullDescription:
        'VoltGrid builds non-flammable ceramic-electrolyte battery racks that deploy into existing commercial switchgear rooms in under 48 hours. Pilot installations across three logistics hubs reduced peak-demand utility surcharges by 34% while guaranteeing sub-millisecond failover.',
      industry: 'CleanTech & Energy',
      businessStage: 'Seed',
      fundingTarget: takaToPoisha(15000000),
      fundingRaised: takaToPoisha(6200000),
      currency: 'BDT',
      fundingStatus: 'Raising',
      businessModel: 'Hardware-as-a-Service lease contracts paired with recurring predictive dispatch telemetry subscriptions.',
      pitchSummary:
        'Replacing legacy lithium-ion backup racks with thermally stable modular solid-state storage tailored for industrial campuses.',
      status: 'active',
      viewCount: 0,
      savedCount: 0,
      interestCount: 0,
      isSample: true,
    },
    {
      id: 'sample_stp_ledgerflow',
      founderId: adminUid,
      founderName: `${adminName} (Sample Venture)`,
      name: 'LedgerFlow Cross-Border Treasury',
      logoUrl: '',
      coverImage: '/src/assets/images/hero_ecosystem_network_1795940888847.jpg',
      shortDescription:
        'Automated BDT supplier settlement and compliance reconciliation infrastructure for export-oriented SMEs.',
      fullDescription:
        'LedgerFlow streamlines invoice verification, FX hedging, and customs documentation for emerging-market manufacturers trading across South Asia, Europe, and North America.',
      industry: 'FinTech',
      businessStage: 'Pre-Seed',
      fundingTarget: takaToPoisha(5000000),
      fundingRaised: takaToPoisha(1800000),
      currency: 'BDT',
      fundingStatus: 'Raising',
      businessModel: '0.35% settlement spread plus tiered monthly SaaS plans for finance teams.',
      pitchSummary:
        'Cutting B2B invoice settlement times from 5 business days to same-day verified clearing.',
      status: 'active',
      viewCount: 0,
      savedCount: 0,
      interestCount: 0,
      isSample: true,
    },
  ];

  try {
    for (const p of sampleProducts) {
      batch.set(doc(db, 'products', p.id), {
        ...p,
        publishedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const s of sampleStartups) {
      batch.set(doc(db, 'startups', s.id), {
        ...s,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'products/startups sample seed');
  }
}

// ============================================================================
// ADMIN-ONLY FEATURED PRODUCTS & PROMOTION REQUESTS
// ============================================================================

function toSortMillis(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const t = Date.parse(val);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof val === 'object' && val !== null) {
    if ('toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
      return (val as { toDate: () => Date }).toDate().getTime();
    }
    if ('seconds' in val && typeof (val as { seconds: number }).seconds === 'number') {
      return (val as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

export function subscribeFeaturedProductsPublic(
  callback: (items: FeaturedProduct[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'featuredProducts'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as FeaturedProduct)
        .filter((fp) => isFeaturedProductCurrentlyActive(fp))
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      callback(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'featuredProducts');
    },
  );
}

export function subscribeAllFeaturedProductsAdmin(
  callback: (items: FeaturedProduct[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'featuredProducts'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as FeaturedProduct)
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      callback(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'featuredProducts');
    },
  );
}

export function subscribeSellerActiveProducts(
  sellerId: string,
  callback: (products: Product[]) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'products'),
    where('sellerId', '==', sellerId),
    where('status', '==', 'active'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as Product)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
      callback(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'products');
    },
  );
}

export async function createFeaturedProductAdmin(input: {
  adminId: string;
  product: Product;
  displayOrder: number;
  promotionStart: Date;
  promotionEnd: Date;
  isActive?: boolean;
  requestId?: string;
}): Promise<FeaturedProduct> {
  if (input.promotionEnd.getTime() <= input.promotionStart.getTime()) {
    throw new Error('Promotion end date must be after the start date.');
  }
  const id = generateId('feat');
  const path = `featuredProducts/${id}`;
  const pricePoisha = normalizeToPoisha(input.product.price, input.product.currency);
  const payload = stripUndefined({
    id,
    productId: input.product.id,
    sellerId: input.product.sellerId,
    sellerName: (input.product.sellerName || 'VentureSphere Seller').slice(0, 120),
    adminId: input.adminId,
    requestId: input.requestId ? input.requestId.slice(0, 128) : undefined,
    productName: input.product.name.slice(0, 140),
    productDescription: (input.product.description || '').slice(0, 3000),
    productCategory: (input.product.category || 'General').slice(0, 80),
    productPrice: Math.max(0, Math.round(pricePoisha)),
    productCurrency: 'BDT',
    productImage: (input.product.images?.[0] || '').slice(0, 800),
    productRating:
      typeof input.product.rating === 'number' && input.product.rating >= 0 && input.product.rating <= 5
        ? input.product.rating
        : undefined,
    displayOrder: Math.max(0, Math.min(10000, Math.floor(input.displayOrder))),
    promotionStart: Timestamp.fromDate(input.promotionStart),
    promotionEnd: Timestamp.fromDate(input.promotionEnd),
    isActive: input.isActive !== false,
    viewCount: 0,
    clickCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'featuredProducts', id), payload);
    return payload as unknown as FeaturedProduct;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateFeaturedProductAdmin(
  featuredId: string,
  updates: {
    displayOrder?: number;
    promotionStart?: Date;
    promotionEnd?: Date;
    isActive?: boolean;
    productName?: string;
    productDescription?: string;
    productPrice?: number;
    productImage?: string;
  },
): Promise<void> {
  const path = `featuredProducts/${featuredId}`;
  if (
    updates.promotionStart &&
    updates.promotionEnd &&
    updates.promotionEnd.getTime() <= updates.promotionStart.getTime()
  ) {
    throw new Error('Promotion end date must be after the start date.');
  }
  const cleanUpdates = stripUndefined({
    ...(updates.displayOrder !== undefined
      ? { displayOrder: Math.max(0, Math.min(10000, Math.floor(updates.displayOrder))) }
      : {}),
    ...(updates.promotionStart ? { promotionStart: Timestamp.fromDate(updates.promotionStart) } : {}),
    ...(updates.promotionEnd ? { promotionEnd: Timestamp.fromDate(updates.promotionEnd) } : {}),
    ...(updates.isActive !== undefined ? { isActive: updates.isActive } : {}),
    ...(updates.productName !== undefined ? { productName: updates.productName.slice(0, 140) } : {}),
    ...(updates.productDescription !== undefined
      ? { productDescription: updates.productDescription.slice(0, 3000) }
      : {}),
    ...(updates.productPrice !== undefined ? { productPrice: Math.max(0, Math.round(updates.productPrice)) } : {}),
    ...(updates.productImage !== undefined ? { productImage: updates.productImage.slice(0, 800) } : {}),
    updatedAt: serverTimestamp(),
  });

  try {
    await updateDoc(doc(db, 'featuredProducts', featuredId), cleanUpdates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteFeaturedProductAdmin(featuredId: string): Promise<void> {
  const path = `featuredProducts/${featuredId}`;
  try {
    await deleteDoc(doc(db, 'featuredProducts', featuredId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function incrementFeaturedViewCount(featuredId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'featuredProducts', featuredId), {
      viewCount: increment(1),
    });
  } catch {
    // Non-critical analytics increment; never disrupt browsing
  }
}

export async function incrementFeaturedClickCount(featuredId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'featuredProducts', featuredId), {
      clickCount: increment(1),
    });
  } catch {
    // Non-critical analytics increment; never disrupt navigation
  }
}

export async function createPromotionRequest(input: {
  sellerId: string;
  sellerName: string;
  product: Product;
  pkg: PromotionPackage;
}): Promise<PromotionRequest> {
  const id = generateId('prq');
  const path = `promotionRequests/${id}`;
  const pricePoisha = normalizeToPoisha(input.product.price, input.product.currency);
  const payload = stripUndefined({
    id,
    sellerId: input.sellerId,
    sellerName: (input.sellerName || 'VentureSphere Seller').slice(0, 120),
    productId: input.product.id,
    productName: input.product.name.slice(0, 140),
    productImage: (input.product.images?.[0] || '').slice(0, 800),
    productPrice: Math.max(0, Math.round(pricePoisha)),
    packageId: input.pkg.id,
    packageName: input.pkg.name.slice(0, 120),
    durationDays: input.pkg.durationDays,
    amount: input.pkg.amountPoisha,
    currency: 'BDT',
    paymentStatus: 'pending',
    approvalStatus: 'pending_payment',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'promotionRequests', id), payload);
    return payload as unknown as PromotionRequest;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function submitPromotionPaymentForVerification(params: {
  requestId: string;
  sellerId: string;
  sellerName: string;
  productId: string;
  productName: string;
  packageId: string;
  amountPoisha: number;
  transactionId: string;
  sessionId: string;
  paymentProvider: PaymentProviderType | 'test_sandbox';
  isTestPayment: boolean;
}): Promise<void> {
  const reqPath = `promotionRequests/${params.requestId}`;
  const payId = generateId('ppay');
  const payPath = `promotionPayments/${payId}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'promotionRequests', params.requestId), {
      paymentStatus: 'payment_verification',
      approvalStatus: 'payment_verification',
      transactionId: params.transactionId.slice(0, 200),
      paymentSessionId: params.sessionId.slice(0, 200),
      paymentProvider: params.paymentProvider,
      isTestPayment: params.isTestPayment,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'promotionPayments', payId), {
      id: payId,
      requestId: params.requestId,
      sellerId: params.sellerId,
      sellerName: params.sellerName.slice(0, 120),
      productId: params.productId,
      productName: params.productName.slice(0, 140),
      packageId: params.packageId.slice(0, 80),
      amount: Math.max(1, Math.round(params.amountPoisha)),
      currency: 'BDT',
      transactionId: params.transactionId.slice(0, 200),
      providerSessionId: params.sessionId.slice(0, 200),
      paymentMethod: params.paymentProvider,
      verificationStatus: 'payment_verification',
      isTestPayment: params.isTestPayment,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${reqPath} + ${payPath}`);
  }
}

export async function cancelUnpaidPromotionRequest(requestId: string): Promise<void> {
  const path = `promotionRequests/${requestId}`;
  try {
    await deleteDoc(doc(db, 'promotionRequests', requestId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeSellerPromotionRequests(
  sellerId: string,
  callback: (items: PromotionRequest[]) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'promotionRequests'),
    where('sellerId', '==', sellerId),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PromotionRequest)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
      callback(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'promotionRequests');
    },
  );
}

export function subscribeAllPromotionRequestsAdmin(
  callback: (items: PromotionRequest[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'promotionRequests'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PromotionRequest)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
      callback(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'promotionRequests');
    },
  );
}

export function subscribeSellerPromotionPayments(
  sellerId: string,
  callback: (items: PromotionPayment[]) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'promotionPayments'),
    where('sellerId', '==', sellerId),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PromotionPayment)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
      callback(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'promotionPayments');
    },
  );
}

export function subscribeAllPromotionPaymentsAdmin(
  callback: (items: PromotionPayment[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'promotionPayments'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PromotionPayment)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
      callback(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'promotionPayments');
    },
  );
}

export async function adminVerifyPromotionPayment(params: {
  request: PromotionRequest;
  adminUid: string;
  paymentDocId?: string;
}): Promise<void> {
  const reqPath = `promotionRequests/${params.request.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'promotionRequests', params.request.id), {
      paymentStatus: 'verified',
      approvalStatus:
        params.request.approvalStatus === 'approved' ? 'approved' : 'pending_admin_approval',
      paidAt: serverTimestamp(),
      reviewedBy: params.adminUid,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (params.paymentDocId) {
      batch.update(doc(db, 'promotionPayments', params.paymentDocId), {
        verificationStatus: 'verified',
        verifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await createNotification({
      userId: params.request.sellerId,
      actorId: params.adminUid,
      type: 'promotion',
      title: 'Promotion payment verified',
      body: `Payment of ${formatBdtFromPoisha(params.request.amount)} for "${params.request.productName}" is verified and pending Admin approval.`,
      link: '/dashboard/seller/promotions',
    }).catch(() => undefined);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, reqPath);
  }
}

export async function adminApprovePromotionRequest(params: {
  request: PromotionRequest;
  product: Product;
  adminUid: string;
  promotionStart: Date;
  promotionEnd: Date;
  displayOrder: number;
  paymentDocId?: string;
}): Promise<FeaturedProduct> {
  if (params.request.paymentStatus !== 'verified' && !params.paymentDocId) {
    throw new Error('Cannot approve an unpaid promotion request. Verify payment first.');
  }
  if (params.promotionEnd.getTime() <= params.promotionStart.getTime()) {
    throw new Error('Promotion end date must be after start date.');
  }

  const featuredId = generateId('feat');
  const pricePoisha = normalizeToPoisha(params.product.price, params.product.currency);
  const featuredPayload = stripUndefined({
    id: featuredId,
    productId: params.product.id,
    sellerId: params.product.sellerId,
    sellerName: (params.product.sellerName || params.request.sellerName || 'VentureSphere Seller').slice(0, 120),
    adminId: params.adminUid,
    requestId: params.request.id,
    productName: params.product.name.slice(0, 140),
    productDescription: (params.product.description || '').slice(0, 3000),
    productCategory: (params.product.category || 'General').slice(0, 80),
    productPrice: Math.max(0, Math.round(pricePoisha)),
    productCurrency: 'BDT',
    productImage: (params.product.images?.[0] || params.request.productImage || '').slice(0, 800),
    productRating:
      typeof params.product.rating === 'number' && params.product.rating >= 0 && params.product.rating <= 5
        ? params.product.rating
        : undefined,
    displayOrder: Math.max(0, Math.min(10000, Math.floor(params.displayOrder))),
    promotionStart: Timestamp.fromDate(params.promotionStart),
    promotionEnd: Timestamp.fromDate(params.promotionEnd),
    isActive: true,
    viewCount: 0,
    clickCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'promotionRequests', params.request.id), {
      paymentStatus: 'verified',
      approvalStatus: 'approved',
      paidAt: params.request.paidAt || serverTimestamp(),
      reviewedBy: params.adminUid,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (params.paymentDocId) {
      batch.update(doc(db, 'promotionPayments', params.paymentDocId), {
        verificationStatus: 'verified',
        verifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'featuredProducts', featuredId), featuredPayload);
    await batch.commit();

    await createNotification({
      userId: params.request.sellerId,
      actorId: params.adminUid,
      type: 'promotion',
      title: 'Featured product approved!',
      body: `"${params.product.name}" has been approved by Admin and scheduled in the Featured Products showcase.`,
      link: '/dashboard/seller/promotions',
    }).catch(() => undefined);

    return featuredPayload as unknown as FeaturedProduct;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `promotionRequests/${params.request.id}`);
  }
}

export async function adminRejectPromotionRequest(params: {
  request: PromotionRequest;
  adminUid: string;
  rejectionReason: string;
}): Promise<void> {
  const path = `promotionRequests/${params.request.id}`;
  try {
    await updateDoc(doc(db, 'promotionRequests', params.request.id), {
      approvalStatus: 'rejected',
      rejectionReason: params.rejectionReason.trim().slice(0, 500),
      reviewedBy: params.adminUid,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await createNotification({
      userId: params.request.sellerId,
      actorId: params.adminUid,
      type: 'promotion',
      title: 'Promotion request rejected',
      body: params.rejectionReason.trim()
        ? `Your promotion request for "${params.request.productName}" was rejected: ${params.rejectionReason.trim()}`
        : `Your promotion request for "${params.request.productName}" was rejected by Admin.`,
      link: '/dashboard/seller/promotions',
    }).catch(() => undefined);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdatePromotionRequestStatus(params: {
  requestId: string;
  adminUid: string;
  approvalStatus: PromotionRequestStatus;
}): Promise<void> {
  const path = `promotionRequests/${params.requestId}`;
  try {
    await updateDoc(doc(db, 'promotionRequests', params.requestId), {
      approvalStatus: params.approvalStatus,
      reviewedBy: params.adminUid,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

