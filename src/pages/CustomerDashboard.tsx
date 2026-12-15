import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Heart, PackageCheck, ShoppingBag, Trash2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Order, PaymentProviderType, Product } from '../../shared/types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { EmptyState, StatusText } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  formatCurrency,
  formatDateLabel,
  normalizeToPoisha,
  poishaToTaka,
  takaToPoisha,
} from '../lib/validation.ts';
import {
  cancelPendingOrder,
  subscribeActiveProducts,
  subscribeCustomerOrders,
} from '../services/firestoreService.ts';

export function CustomerOverview() {
  const { firebaseUser } = useAuth();
  const { wishlistIds, addToCart } = useCart();
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubO = subscribeCustomerOrders(firebaseUser.uid, setOrders);
    const unsubP = subscribeActiveProducts(setProducts);
    return () => {
      unsubO();
      unsubP();
    };
  }, [firebaseUser]);

  const pendingOrders = orders.filter(
    (o) =>
      o.orderStatus === 'pending' ||
      o.orderStatus === 'confirmed' ||
      o.orderStatus === 'processing' ||
      o.orderStatus === 'shipped',
  ).length;
  const completedOrders = orders.filter((o) => o.orderStatus === 'delivered').length;

  const chartData = useMemo(() => {
    return orders.slice(0, 6).reverse().map((o) => ({
      id: o.id.slice(-6),
      totalTaka: poishaToTaka(normalizeToPoisha(o.total, o.currency)),
    }));
  }, [orders]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Customer Overview</h1>
        <p className="text-sm text-[#94A3B8]">
          Track your BDT orders, wishlist items, and marketplace recommendations.
        </p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Total Orders</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#F8FAFC]">{orders.length}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Active Orders</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-amber-400">{pendingOrders}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Completed Orders</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#10B981]">{completedOrders}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Wishlist Items</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#3478F6]">{wishlistIds.length}</div>
        </div>
      </div>

      {/* Order Spend Chart & Recent Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Recent Order Totals (BDT)</h2>
          {chartData.length === 0 ? (
            <p className="text-sm text-[#94A3B8] py-12 text-center">
              No order history yet. Your verified BDT order totals will chart here.
            </p>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="id" stroke="#94A3B8" fontSize={12} />
                  <YAxis stroke="#94A3B8" fontSize={12} />
                  <Tooltip
                    formatter={(value) => [formatCurrency(takaToPoisha(Number(value ?? 0)), 'BDT'), 'Order Total']}
                    contentStyle={{ backgroundColor: '#111827', borderColor: '#334155', color: '#F8FAFC' }}
                  />
                  <Bar dataKey="totalTaka" name="Total (৳)" fill="#6654F1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#F8FAFC]">Recent Orders</h2>
            <Link to="/dashboard/customer/orders" className="text-xs text-[#3478F6] hover:underline">
              View all
            </Link>
          </div>
          {orders.length === 0 ? (
            <p className="text-sm text-[#94A3B8] py-10 text-center">No orders placed yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {orders.slice(0, 4).map((o) => (
                <div key={o.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-mono-tabular text-sm font-medium text-[#F8FAFC]">{o.id}</div>
                    <div className="text-xs text-[#94A3B8]">
                      {o.items.length} item(s) · {formatDateLabel(o.createdAt)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono-tabular text-sm font-semibold text-[#F8FAFC]">
                      {formatCurrency(o.total, o.currency)}
                    </div>
                    <StatusText status={o.orderStatus} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Product Recommendations */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#F8FAFC]">Marketplace Recommendations</h2>
          <Link to="/marketplace" className="text-xs text-[#3478F6] hover:underline">
            Explore Marketplace
          </Link>
        </div>
        {products.length === 0 ? (
          <EmptyState
            title="No marketplace products yet"
            description="Active seller listings will appear here once published."
            icon={<ShoppingBag className="w-5 h-5" />}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {products.slice(0, 3).map((p) => (
              <div key={p.id} className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-hidden">
                <Link to={`/marketplace/${p.id}`} className="block aspect-[4/3] bg-[#111827]">
                  <ResilientImage src={p.images[0]} alt={p.name} label={p.name} />
                </Link>
                <div className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/marketplace/${p.id}`} className="text-sm font-semibold text-[#F8FAFC] truncate block">
                      {p.name}
                    </Link>
                    <div className="font-mono-tabular text-xs text-[#3478F6] mt-0.5">
                      {formatCurrency(p.price, p.currency)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={p.stock <= 0}
                    onClick={() => void addToCart(p, 1)}
                    className="px-3 py-1.5 rounded-lg bg-[#6654F1] text-white text-xs font-medium shrink-0 disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function CustomerWishlistView() {
  const { wishlistIds, toggleWishlist, addToCart } = useCart();
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    const unsub = subscribeActiveProducts(setProducts);
    return () => unsub();
  }, []);

  const wishlisted = products.filter((p) => wishlistIds.includes(p.id));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">My Wishlist</h1>
        <p className="text-sm text-[#94A3B8]">Saved marketplace products synced across sessions.</p>
      </div>

      {wishlisted.length === 0 ? (
        <EmptyState
          title="Your wishlist is empty"
          description="Save products while browsing the Marketplace to compare and purchase later."
          icon={<Heart className="w-5 h-5" />}
          action={
            <Link to="/marketplace" className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium">
              Browse Marketplace
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {wishlisted.map((p) => (
            <div key={p.id} className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-hidden flex flex-col justify-between">
              <div>
                <Link to={`/marketplace/${p.id}`} className="block aspect-[4/3] bg-[#111827]">
                  <ResilientImage src={p.images[0]} alt={p.name} label={p.name} />
                </Link>
                <div className="p-4 space-y-1">
                  <div className="text-xs text-[#94A3B8]">{p.category}</div>
                  <Link to={`/marketplace/${p.id}`} className="text-base font-semibold text-[#F8FAFC] block truncate">
                    {p.name}
                  </Link>
                  <div className="font-mono-tabular text-sm font-bold text-[#3478F6]">
                    {formatCurrency(p.price, p.currency)}
                  </div>
                </div>
              </div>
              <div className="px-4 pb-4 flex items-center gap-2">
                <button
                  type="button"
                  disabled={p.stock <= 0}
                  onClick={() => void addToCart(p, 1)}
                  className="flex-1 py-2 rounded-lg bg-[#6654F1] text-white text-xs font-medium disabled:opacity-50"
                >
                  Move to Cart
                </button>
                <button
                  type="button"
                  onClick={() => void toggleWishlist(p.id)}
                  className="p-2 rounded-lg border border-slate-700 text-[#94A3B8] hover:text-[#EF4444]"
                  aria-label="Remove from wishlist"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CustomerOrdersView() {
  const { firebaseUser, getIdToken } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const [orders, setOrders] = useState<Order[]>([]);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [verificationBanner, setVerificationBanner] = useState<{
    type: 'success' | 'warning';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeCustomerOrders(firebaseUser.uid, setOrders);
    return () => unsub();
  }, [firebaseUser]);

  // Verify payment session when returning from Stripe / SSLCOMMERZ / bKash redirect
  useEffect(() => {
    const checkoutState = searchParams.get('checkout');
    const orderIdParam = searchParams.get('order_id');
    const providerParam = (searchParams.get('provider') || 'stripe') as PaymentProviderType;
    const rawSessionId =
      searchParams.get('paymentID') ||
      searchParams.get('val_id') ||
      searchParams.get('session_id');
    const sessionId =
      rawSessionId && rawSessionId !== '{CHECKOUT_SESSION_ID}' ? rawSessionId : null;
    const valId = searchParams.get('val_id') || undefined;

    if (!firebaseUser || !checkoutState) return;

    if (checkoutState === 'failed' || checkoutState === 'cancelled') {
      setVerificationBanner({
        type: 'warning',
        text: `Payment for ${orderIdParam || 'your order'} was ${checkoutState}. No charge was confirmed.`,
      });
      return;
    }

    if (checkoutState !== 'success' || !sessionId) return;

    const isSandboxMode = searchParams.get('mode') === 'sandbox';
    let active = true;
    (async () => {
      const token = await getIdToken();
      if (!token) return;
      const resp = await fetch('/api/payments/verify-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          provider: providerParam,
          sessionId,
          valId,
        }),
      });
      const data = (await resp.json()) as {
        paid?: boolean;
        sandboxFallback?: boolean;
        transactionId?: string;
        firestoreUpdated?: boolean;
        firestoreNote?: string;
        error?: string;
      };
      if (!active) return;
      if (resp.ok && data.paid) {
        const sandbox = Boolean(data.sandboxFallback || isSandboxMode);
        setVerificationBanner({
          type: 'success',
          text: sandbox
            ? data.firestoreUpdated
              ? `Demo / Sandbox Fallback payment verified (Ref: ${data.transactionId || sessionId}) and order updated.`
              : `Demo / Sandbox Fallback payment verified (Ref: ${data.transactionId || sessionId}). Order saved in sandbox test state.`
            : data.firestoreUpdated
              ? `Payment verified via ${providerParam.toUpperCase()} (Ref: ${data.transactionId || sessionId}) and order updated.`
              : `Payment verified via ${providerParam.toUpperCase()} (${data.firestoreNote || 'awaiting webhook/IAM sync'}).`,
        });
      } else {
        setVerificationBanner({
          type: 'warning',
          text: data.error || 'Payment return could not be verified yet. Order remains pending.',
        });
      }
    })().catch(() => {});

    return () => {
      active = false;
    };
  }, [firebaseUser, getIdToken, searchParams]);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await cancelPendingOrder(cancelTarget.id);
      showToast(`Order ${cancelTarget.id} cancelled.`, 'info');
      setCancelTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel order.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const trackingSteps = ['pending', 'confirmed', 'processing', 'shipped', 'delivered'];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">My Orders &amp; Tracking</h1>
        <p className="text-sm text-[#94A3B8]">
          Live BDT order totals, payment verification states, transaction references, and fulfillment tracking.
        </p>
      </div>

      {verificationBanner && (
        <div
          className={`rounded-xl border p-4 flex items-center gap-3 text-sm ${
            verificationBanner.type === 'success'
              ? 'bg-[#10B981]/10 border-[#10B981]/30 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
          }`}
        >
          {verificationBanner.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
          )}
          <span>{verificationBanner.text}</span>
        </div>
      )}

      {orders.length === 0 ? (
        <EmptyState
          title="No orders yet"
          description="Orders you place through the Marketplace checkout will appear here with tracking updates."
          icon={<PackageCheck className="w-5 h-5" />}
          action={
            <Link to="/marketplace" className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium">
              Shop Marketplace
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const stepIndex = trackingSteps.indexOf(order.orderStatus);
            const txRef = order.transactionId || order.stripeSessionId;
            return (
              <div key={order.id} className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono-tabular text-sm font-bold text-[#F8FAFC]">{order.id}</span>
                      <StatusText status={order.orderStatus} />
                      <span className="text-xs text-[#94A3B8]">
                        Payment: <StatusText status={order.paymentStatus} />
                      </span>
                    </div>
                    <div className="text-xs text-[#94A3B8] mt-1">
                      Placed {formatDateLabel(order.createdAt)} · Gateway: {order.paymentProvider.toUpperCase()}
                      {txRef ? ` · Ref: ${txRef}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="font-mono-tabular text-lg font-bold text-[#F8FAFC]">
                      {formatCurrency(order.total, order.currency)}
                    </div>
                    {order.orderStatus === 'pending' && order.paymentStatus === 'pending' && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(order)}
                        className="px-3 py-1.5 rounded-lg border border-[#EF4444]/40 text-xs font-medium text-[#EF4444] hover:bg-[#EF4444]/10"
                      >
                        Cancel Order
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Stepper */}
                {order.orderStatus !== 'cancelled' && (
                  <div className="grid grid-cols-5 gap-2">
                    {trackingSteps.map((step, idx) => (
                      <div key={step} className="space-y-1.5">
                        <div
                          className={`h-1.5 rounded-full ${
                            stepIndex >= idx ? 'bg-[#6654F1]' : 'bg-[#111827]'
                          }`}
                        />
                        <div className="text-[11px] capitalize text-[#94A3B8]">{step}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="divide-y divide-slate-800/70">
                  {order.items.map((item, i) => (
                    <div key={`${item.productId}_${i}`} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div className="flex items-center gap-3 min-w-0">
                        <Link
                          to={`/marketplace/${item.productId}`}
                          className="w-10 h-10 rounded-lg overflow-hidden bg-[#111827] border border-slate-800 shrink-0"
                        >
                          <ResilientImage src={item.image} alt={item.name} label={item.name} />
                        </Link>
                        <div className="min-w-0">
                          <Link
                            to={`/marketplace/${item.productId}`}
                            className="text-[#F8FAFC] font-medium hover:text-[#3478F6] transition-colors truncate block"
                          >
                            {item.name}
                          </Link>
                          <span className="text-xs text-[#94A3B8]">
                            × {item.quantity} ({item.sellerName})
                          </span>
                        </div>
                      </div>
                      <span className="font-mono-tabular text-[#F8FAFC] shrink-0">
                        {formatCurrency(normalizeToPoisha(item.lineTotal, order.currency), 'BDT')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Pending Order"
        description={`Are you sure you want to cancel order ${cancelTarget?.id}?`}
        confirmLabel="Cancel Order"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
