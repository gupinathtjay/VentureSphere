import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CreditCard, Minus, Plus, ShieldCheck, ShoppingBag, Trash2 } from 'lucide-react';
import { calculateCheckoutTotalsPoisha } from '../../shared/currency.ts';
import type { OrderItem, PaymentProviderType, PlatformSettings } from '../../shared/types.ts';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { EmptyState } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { getStripeJs, getStripePublishableKeyStatus } from '../lib/stripe.ts';
import { formatCurrency, normalizeToPoisha, shippingAddressSchema } from '../lib/validation.ts';
import {
  attachOrderPaymentSession,
  createPendingOrder,
  getPlatformSettings,
  getProductById,
} from '../services/firestoreService.ts';

interface ProviderStatus {
  currency?: string;
  stripe: {
    configured: boolean;
    keyValid?: boolean;
    sandboxFallbackAvailable?: boolean;
    keyLength?: number;
    keyPrefix?: string;
    publishableKeyValid?: boolean;
    publishableKey?: string;
    publishableKeyError?: string;
    webhookConfigured: boolean;
    mode: string;
    error?: string;
    sandboxNote?: string;
  };
  sslcommerz: { configured: boolean; sandbox: boolean };
  bkash: { configured: boolean; sandbox: boolean };
}

interface ServerCalculation {
  subtotalPoisha: number;
  shippingFeePoisha: number;
  discountPoisha: number;
  taxPoisha: number;
  totalPoisha: number;
}

export function CartCheckoutPage() {
  const navigate = useNavigate();
  const { firebaseUser, profile, getIdToken } = useAuth();
  const { items, subtotal, updateQuantity, removeFromCart, clearCart } = useCart();
  const { showToast } = useToast();

  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [providers, setProviders] = useState<ProviderStatus | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<PaymentProviderType>('stripe');
  const [serverCalc, setServerCalc] = useState<ServerCalculation | null>(null);
  const [calculatingServer, setCalculatingServer] = useState(false);

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState('Dhaka');
  const [country, setCountry] = useState('Bangladesh');
  const [postalCode, setPostalCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [gatewayNotice, setGatewayNotice] = useState('');
  const [checkoutLaunch, setCheckoutLaunch] = useState<{
    orderId: string;
    provider: PaymentProviderType;
    url: string;
    note?: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (profile?.fullName && !fullName) {
      setFullName(profile.fullName);
    }
    if (profile?.phone && !phone) {
      setPhone(profile.phone);
    }
  }, [fullName, phone, profile?.fullName, profile?.phone]);

  useEffect(() => {
    void getPlatformSettings().then(setSettings);
    fetch('/api/payments/providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setProviders(data as ProviderStatus);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setGatewayNotice('');
    setErrorMsg('');
  }, [selectedProvider]);

  // Live backend authoritative poisha calculation when signed in
  useEffect(() => {
    if (!firebaseUser || items.length === 0) {
      setServerCalc(null);
      return;
    }

    let active = true;
    setCalculatingServer(true);
    (async () => {
      const token = await getIdToken();
      if (!token || !active) {
        if (active) setCalculatingServer(false);
        return;
      }
      const resp = await fetch('/api/payments/calculate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        }),
      });
      if (!resp.ok) {
        if (active) setCalculatingServer(false);
        return;
      }
      const data = (await resp.json()) as ServerCalculation;
      if (active) {
        setServerCalc(data);
        setCalculatingServer(false);
      }
    })().catch(() => {
      if (active) setCalculatingServer(false);
    });

    return () => {
      active = false;
    };
  }, [firebaseUser, getIdToken, items]);

  const fallbackTotals = useMemo(() => {
    return calculateCheckoutTotalsPoisha({
      items: items.map((i) => ({
        unitPricePoisha: normalizeToPoisha(i.price, i.currency || 'BDT'),
        quantity: i.quantity,
      })),
      shippingFeeFlatPoisha: settings?.shippingFeeFlat ?? 12000,
      freeShippingThresholdPoisha: settings?.freeShippingThreshold ?? 500000,
      taxPercent: settings?.taxPercent ?? 0,
      discountPoisha: 0,
    });
  }, [items, settings]);

  const displaySubtotal = serverCalc?.subtotalPoisha ?? subtotal ?? fallbackTotals.subtotal;
  const displayShipping = serverCalc?.shippingFeePoisha ?? fallbackTotals.shippingFee;
  const displayDiscount = serverCalc?.discountPoisha ?? fallbackTotals.discount;
  const displayTax = serverCalc?.taxPoisha ?? fallbackTotals.tax;
  const displayTotal = serverCalc?.totalPoisha ?? fallbackTotals.total;
  const freeThresholdPoisha = settings?.freeShippingThreshold ?? 500000;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setGatewayNotice('');
    setCheckoutLaunch(null);

    if (!firebaseUser || !profile) {
      showToast('Please sign in to complete your purchase.', 'info');
      navigate('/login');
      return;
    }

    const parsedAddress = shippingAddressSchema.safeParse({
      fullName,
      phone,
      line1,
      city,
      country,
      postalCode,
    });

    if (!parsedAddress.success) {
      setErrorMsg(parsedAddress.error.issues[0]?.message || 'Check your shipping address.');
      return;
    }

    setSubmitting(true);
    try {
      const verifiedItems: OrderItem[] = [];
      for (const item of items) {
        const liveProduct = await getProductById(item.productId);
        if (!liveProduct || liveProduct.status !== 'active') {
          throw new Error(`${item.name} is no longer available.`);
        }
        if (liveProduct.stock < item.quantity) {
          throw new Error(`Insufficient stock for ${liveProduct.name}. Only ${liveProduct.stock} left.`);
        }
        const unitPricePoisha = normalizeToPoisha(liveProduct.price, liveProduct.currency);
        const lineTotalPoisha = unitPricePoisha * item.quantity;
        verifiedItems.push({
          productId: liveProduct.id,
          sellerId: liveProduct.sellerId,
          sellerName: liveProduct.sellerName,
          name: liveProduct.name,
          unitPrice: unitPricePoisha,
          quantity: item.quantity,
          lineTotal: lineTotalPoisha,
          image: liveProduct.images[0] || '',
        });
      }

      // Force-refresh ID token so Firestore security rules receive up-to-date email_verified claims
      const idToken = await getIdToken(true);
      if (!idToken) {
        throw new Error('Authentication token expired. Please sign in again.');
      }

      // Query server-authoritative calculation before creating pending order
      let authoritativeTotals = calculateCheckoutTotalsPoisha({
        items: verifiedItems.map((i) => ({ unitPricePoisha: i.unitPrice, quantity: i.quantity })),
        shippingFeeFlatPoisha: settings?.shippingFeeFlat ?? 12000,
        freeShippingThresholdPoisha: settings?.freeShippingThreshold ?? 500000,
        taxPercent: settings?.taxPercent ?? 0,
        discountPoisha: 0,
      });

      const calcResp = await fetch('/api/payments/calculate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          items: verifiedItems.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        }),
      });
      if (calcResp.ok) {
        const calcJson = (await calcResp.json()) as ServerCalculation;
        if (Number.isFinite(calcJson.subtotalPoisha) && Number.isFinite(calcJson.totalPoisha)) {
          authoritativeTotals = {
            subtotal: calcJson.subtotalPoisha,
            shippingFee: Number.isFinite(calcJson.shippingFeePoisha) ? calcJson.shippingFeePoisha : 0,
            discount: Number.isFinite(calcJson.discountPoisha) ? calcJson.discountPoisha : 0,
            tax: Number.isFinite(calcJson.taxPoisha) ? calcJson.taxPoisha : 0,
            total: calcJson.totalPoisha,
          };
        }
      }

      const customerEmail = (profile.email || firebaseUser.email || '').trim();
      if (customerEmail.length < 3) {
        throw new Error('A valid email address on your account is required to place an order.');
      }

      const orderId = await createPendingOrder({
        customerId: firebaseUser.uid,
        customerName: parsedAddress.data.fullName,
        customerEmail,
        shippingAddress: parsedAddress.data,
        items: verifiedItems,
        subtotal: authoritativeTotals.subtotal,
        shippingFee: authoritativeTotals.shippingFee,
        discount: authoritativeTotals.discount,
        tax: authoritativeTotals.tax,
        total: authoritativeTotals.total,
        paymentProvider: selectedProvider,
      });

      const resp = await fetch('/api/payments/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          orderId,
          provider: selectedProvider,
          items: verifiedItems.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
          })),
          customerName: parsedAddress.data.fullName,
          customerPhone: parsedAddress.data.phone,
          shippingCity: parsedAddress.data.city,
          shippingAddressLine: parsedAddress.data.line1,
          shippingCountry: parsedAddress.data.country,
        }),
      });

      if (selectedProvider === 'stripe') {
        // Pre-initialize frontend Stripe.js when VITE_STRIPE_PUBLISHABLE_KEY is configured
        void getStripeJs(providers?.stripe.publishableKey);
      }

      const sessionData = (await resp.json()) as {
        configured?: boolean;
        sandboxFallback?: boolean;
        checkoutUrl?: string;
        sessionId?: string;
        transactionId?: string;
        code?: string;
        message?: string;
        error?: string;
      };

      if (!resp.ok) {
        throw new Error(sessionData.error || sessionData.message || 'Unable to initiate checkout session.');
      }

      if (sessionData.configured && sessionData.checkoutUrl && sessionData.sessionId) {
        setGatewayNotice('');
        await attachOrderPaymentSession(orderId, sessionData.sessionId, sessionData.transactionId);
        await clearCart();

        if (sessionData.sandboxFallback) {
          const parsedTarget = new URL(sessionData.checkoutUrl, window.location.origin);
          showToast(`Order ${orderId} placed via Demo / Sandbox Fallback.`, 'success');
          navigate(`${parsedTarget.pathname}${parsedTarget.search}`);
          return;
        }

        const inIframe = typeof window !== 'undefined' && window.self !== window.top;
        if (!inIframe) {
          window.location.assign(sessionData.checkoutUrl);
          return;
        }
        try {
          window.top?.location.assign(sessionData.checkoutUrl);
          return;
        } catch {
          // Cross-origin iframe (e.g. preview embed) blocks top navigation and Stripe denies framing;
          // surface a clean top-level launch button instead of a refused-to-connect screen.
          setCheckoutLaunch({
            orderId,
            provider: selectedProvider,
            url: sessionData.checkoutUrl,
            note: sessionData.message,
          });
          showToast(`Order ${orderId} created. Click Launch Checkout to complete payment.`, 'success');
          return;
        }
      }

      // Gateway credentials absent/invalid or gateway returned a non-redirect condition:
      // keep order honestly in 'pending' state without crashing or faking payment success
      await clearCart();
      const publishableStatus = getStripePublishableKeyStatus(
        providers?.stripe.publishableKey,
        providers?.stripe.publishableKeyError,
      );
      const extraClientNote =
        selectedProvider === 'stripe' && !publishableStatus.valid && publishableStatus.error
          ? ` (${publishableStatus.error})`
          : '';
      setGatewayNotice(
        (sessionData.message ||
          `Order ${orderId} was created with status Pending (${formatCurrency(authoritativeTotals.total, 'BDT')}). Configure ${selectedProvider.toUpperCase()} server credentials to complete verified live payment.`) +
          extraClientNote,
      );
      showToast(`Order ${orderId} saved as pending payment.`, 'info');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const stripePublishableStatus = useMemo(
    () =>
      getStripePublishableKeyStatus(
        providers?.stripe.publishableKey,
        providers?.stripe.publishableKeyError,
      ),
    [providers?.stripe.publishableKey, providers?.stripe.publishableKeyError],
  );

  useEffect(() => {
    if (selectedProvider === 'stripe' && providers?.stripe.configured && stripePublishableStatus.valid) {
      setGatewayNotice('');
    }
  }, [providers?.stripe.configured, selectedProvider, stripePublishableStatus.valid]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F8FAFC]">Shopping Cart &amp; Checkout</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            All totals are calculated in Bangladeshi Taka (BDT) and re-verified on the server before payment initiation.
          </p>
        </div>
        <Link to="/marketplace" className="text-sm font-medium text-[#3478F6] hover:underline whitespace-nowrap">
          Continue Shopping
        </Link>
      </div>

      {checkoutLaunch && (
        <div className="rounded-xl bg-[#151D2E] border border-[#10B981]/40 p-5 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
          <div className="space-y-3 text-sm">
            <p className="font-semibold text-[#F8FAFC]">
              {checkoutLaunch.provider === 'stripe'
                ? 'Stripe Test Checkout Ready'
                : `${checkoutLaunch.provider.toUpperCase()} Checkout Ready`}
            </p>
            <p className="text-[#94A3B8] leading-relaxed">
              Order <span className="font-mono-tabular text-[#F8FAFC]">{checkoutLaunch.orderId}</span> has been
              created. {checkoutLaunch.note ? `${checkoutLaunch.note} ` : ''}Open the hosted checkout page in a
              top-level window to complete your payment safely.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={checkoutLaunch.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white font-semibold"
              >
                <CreditCard className="w-4 h-4" />
                Launch {checkoutLaunch.provider === 'stripe' ? 'Stripe Test Checkout' : 'Payment Gateway'}
              </a>
              <Link
                to="/dashboard/customer/orders"
                className="inline-block text-[#3478F6] font-medium hover:underline"
              >
                View Order in My Orders
              </Link>
            </div>
          </div>
        </div>
      )}

      {gatewayNotice && (
        <div className="rounded-xl bg-[#151D2E] border border-amber-500/40 p-5 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-2 text-sm">
            <p className="font-semibold text-[#F8FAFC]">Payment Gateway Configuration Required</p>
            <p className="text-[#94A3B8] leading-relaxed">{gatewayNotice}</p>
            <Link
              to="/dashboard/customer/orders"
              className="inline-block text-[#3478F6] font-medium hover:underline"
            >
              View Pending Order in My Orders
            </Link>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          title="Your shopping cart is empty"
          description="Explore verified products in the Marketplace to add items to your cart."
          icon={<ShoppingBag className="w-5 h-5" />}
          action={
            <Link
              to="/marketplace"
              className="px-5 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium"
            >
              Explore Marketplace
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Cart Items */}
          <div className="lg:col-span-7 space-y-4">
            {items.map((item) => (
              <div
                key={item.productId}
                className="rounded-xl bg-[#151D2E] border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center gap-4"
              >
                <div className="w-24 h-20 rounded-lg overflow-hidden bg-[#111827] shrink-0">
                  <ResilientImage src={item.image} alt={item.name} label={item.name} />
                </div>
                <div className="flex-1 min-w-0">
                  <Link
                    to={`/marketplace/${item.productId}`}
                    className="text-base font-semibold text-[#F8FAFC] hover:text-[#3478F6] truncate block"
                  >
                    {item.name}
                  </Link>
                  <div className="text-xs text-[#94A3B8] mt-0.5">Seller: {item.sellerName}</div>
                  <div className="font-mono-tabular text-sm font-semibold text-[#F8FAFC] mt-1">
                    {formatCurrency(item.price, item.currency || 'BDT')} each
                  </div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3">
                  <div className="inline-flex items-center rounded-lg bg-[#111827] border border-slate-700">
                    <button
                      type="button"
                      onClick={() => void updateQuantity(item.productId, item.quantity - 1)}
                      className="p-2 text-[#94A3B8] hover:text-[#F8FAFC]"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono-tabular px-3 text-sm font-semibold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => void updateQuantity(item.productId, item.quantity + 1)}
                      className="p-2 text-[#94A3B8] hover:text-[#F8FAFC]"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeFromCart(item.productId)}
                    className="p-2 rounded-lg text-[#94A3B8] hover:text-[#EF4444] hover:bg-slate-800"
                    aria-label="Remove item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Checkout Form */}
          <form
            onSubmit={handleCheckout}
            className="lg:col-span-5 rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#F8FAFC]">Order &amp; Shipping Summary</h2>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#10B981]">
                <ShieldCheck className="w-3.5 h-3.5" />
                BDT Verified
              </span>
            </div>

            {errorMsg && (
              <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-2.5 text-sm text-red-200">
                {errorMsg}
              </div>
            )}

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#94A3B8]" htmlFor="ship-name">
                    Recipient Full Name
                  </label>
                  <input
                    id="ship-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[#94A3B8]" htmlFor="ship-phone">
                    Phone Number
                  </label>
                  <input
                    id="ship-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+880 1XXX-XXXXXX"
                    className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#94A3B8]" htmlFor="ship-line1">
                  Delivery Address
                </label>
                <input
                  id="ship-line1"
                  type="text"
                  required
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                  placeholder="House, road, sector, apartment"
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#94A3B8]" htmlFor="ship-city">
                    City / District
                  </label>
                  <input
                    id="ship-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[#94A3B8]" htmlFor="ship-postal">
                    Postal Code
                  </label>
                  <input
                    id="ship-postal"
                    type="text"
                    required
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="1212"
                    className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#94A3B8]" htmlFor="ship-country">
                  Country
                </label>
                <input
                  id="ship-country"
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                />
              </div>
            </div>

            {/* Payment Provider Selector */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <span className="text-xs font-medium text-[#94A3B8]">Payment Method (BDT)</span>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedProvider('stripe')}
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    selectedProvider === 'stripe'
                      ? 'bg-[#6654F1]/15 border-[#6654F1]'
                      : 'bg-[#111827] border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-sm font-medium text-[#F8FAFC]">
                    <span>
                      {providers?.stripe.configured
                        ? 'Stripe Checkout (Test Mode)'
                        : providers?.stripe.sandboxFallbackAvailable
                          ? 'Stripe Checkout (Demo / Sandbox Fallback)'
                          : 'Stripe Checkout (Test Mode)'}
                    </span>
                    <span
                      className={`text-xs ${
                        providers?.stripe.configured
                          ? 'text-[#10B981]'
                          : providers?.stripe.sandboxFallbackAvailable
                            ? 'text-[#3478F6]'
                            : 'text-[#94A3B8]'
                      }`}
                    >
                      {providers?.stripe.configured
                        ? stripePublishableStatus.valid
                          ? 'Configured'
                          : 'Publishable Key Missing'
                        : providers?.stripe.sandboxFallbackAvailable
                          ? 'Sandbox Ready'
                          : providers?.stripe.mode === 'invalid'
                            ? 'Invalid Secret Key'
                            : 'Secret Required'}
                    </span>
                  </div>
                  {selectedProvider === 'stripe' &&
                    providers?.stripe.sandboxFallbackAvailable &&
                    !providers?.stripe.configured && (
                      <p className="mt-1.5 text-[11px] text-[#94A3B8] leading-relaxed">
                        Demo / Sandbox Fallback is active (server key length: {providers.stripe.keyLength ?? 0}, prefix:{' '}
                        <span className="font-mono-tabular text-[#F8FAFC]">{providers.stripe.keyPrefix ?? 'none'}</span>
                        ). Orders can be tested end-to-end now while waiting for a full sk_test_... key.
                      </p>
                    )}
                  {selectedProvider === 'stripe' &&
                    (providers?.stripe.error ||
                      (!providers?.stripe.sandboxFallbackAvailable && !stripePublishableStatus.valid)) && (
                      <p className="mt-1.5 text-[11px] text-amber-300/90 leading-relaxed">
                        {providers?.stripe.error || stripePublishableStatus.error}
                      </p>
                    )}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedProvider('sslcommerz')}
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    selectedProvider === 'sslcommerz'
                      ? 'bg-[#6654F1]/15 border-[#6654F1]'
                      : 'bg-[#111827] border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-sm font-medium text-[#F8FAFC]">
                    <span>SSLCOMMERZ (Bangladesh Gateway)</span>
                    <span className="text-xs text-[#94A3B8]">
                      {providers?.sslcommerz.configured ? 'Configured' : 'Merchant Setup'}
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedProvider('bkash')}
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    selectedProvider === 'bkash'
                      ? 'bg-[#6654F1]/15 border-[#6654F1]'
                      : 'bg-[#111827] border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-sm font-medium text-[#F8FAFC]">
                    <span>bKash Tokenized Checkout</span>
                    <span className="text-xs text-[#94A3B8]">
                      {providers?.bkash?.configured ? 'Configured' : 'Merchant Setup'}
                    </span>
                  </div>
                </button>
              </div>
            </div>

            {/* Totals Breakdown */}
            <div className="pt-3 border-t border-slate-800 space-y-2 text-sm">
              <div className="flex items-center justify-between text-[#94A3B8]">
                <span>Subtotal ({items.reduce((s, i) => s + i.quantity, 0)} items)</span>
                <span className="font-mono-tabular text-[#F8FAFC]">{formatCurrency(displaySubtotal, 'BDT')}</span>
              </div>
              <div className="flex items-center justify-between text-[#94A3B8]">
                <span>Shipping (Free over {formatCurrency(freeThresholdPoisha, 'BDT')})</span>
                <span className="font-mono-tabular text-[#F8FAFC]">
                  {displayShipping === 0 ? 'Free' : formatCurrency(displayShipping, 'BDT')}
                </span>
              </div>
              {displayDiscount > 0 && (
                <div className="flex items-center justify-between text-[#10B981]">
                  <span>Discount</span>
                  <span className="font-mono-tabular">-{formatCurrency(displayDiscount, 'BDT')}</span>
                </div>
              )}
              {displayTax > 0 && (
                <div className="flex items-center justify-between text-[#94A3B8]">
                  <span>VAT / Tax</span>
                  <span className="font-mono-tabular text-[#F8FAFC]">{formatCurrency(displayTax, 'BDT')}</span>
                </div>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-base font-bold">
                <span>Total Payable (BDT)</span>
                <span className="font-mono-tabular text-[#3478F6]">
                  {calculatingServer ? '...' : formatCurrency(displayTotal, 'BDT')}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <CreditCard className="w-4 h-4" />
              <span>{submitting ? 'Validating & Creating Order...' : 'Proceed to Payment'}</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
