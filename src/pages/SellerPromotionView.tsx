import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  PROMOTION_PACKAGES,
  PROMOTION_STATUS_LABELS,
  getPromotionPackageById,
} from '../../shared/promotions.ts';
import type {
  FeaturedProduct,
  Product,
  PromotionPackage,
  PromotionRequest,
} from '../../shared/types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { EmptyState, StatusText } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { formatCurrency, formatDateLabel } from '../lib/validation.ts';
import {
  cancelUnpaidPromotionRequest,
  createPromotionRequest,
  subscribeFeaturedProductsPublic,
  subscribeSellerActiveProducts,
  subscribeSellerPromotionRequests,
  submitPromotionPaymentForVerification,
} from '../services/firestoreService.ts';
import {
  createPromotionCheckout,
  verifyPromotionPayment,
} from '../services/promotionApiService.ts';

interface PendingTestCheckoutModal {
  request: PromotionRequest;
  sessionId: string;
  challengeSignature: string;
  expiresAt?: string;
  pkg: PromotionPackage;
}

export function SellerPromotionView() {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [products, setProducts] = useState<Product[]>([]);
  const [requests, setRequests] = useState<PromotionRequest[]>([]);
  const [featuredList, setFeaturedList] = useState<FeaturedProduct[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedPackageId, setSelectedPackageId] = useState(PROMOTION_PACKAGES[0].id);
  const [submitting, setSubmitting] = useState(false);
  const [payingRequestId, setPayingRequestId] = useState<string | null>(null);

  const [testModal, setTestModal] = useState<PendingTestCheckoutModal | null>(null);
  const [confirmingTestPay, setConfirmingTestPay] = useState(false);
  const [testCardConsent, setTestCardConsent] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<PromotionRequest | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubP = subscribeSellerActiveProducts(firebaseUser.uid, (list) => {
      setProducts(list);
      setSelectedProductId((prev) => prev || list[0]?.id || '');
    });
    const unsubR = subscribeSellerPromotionRequests(firebaseUser.uid, (list) => {
      setRequests(list);
      setLoading(false);
    });
    const unsubF = subscribeFeaturedProductsPublic((list) => {
      setFeaturedList(list.filter((fp) => fp.sellerId === firebaseUser.uid));
    });
    return () => {
      unsubP();
      unsubR();
      unsubF();
    };
  }, [firebaseUser]);

  // Handle Stripe Checkout return callback
  useEffect(() => {
    const promoStatus = searchParams.get('promo_status');
    const requestId = searchParams.get('request_id');
    const sessionId = searchParams.get('session_id');
    if (!promoStatus || !requestId || !firebaseUser || !profile) return;

    const clearParams = () => {
      const next = new URLSearchParams(searchParams);
      next.delete('promo_status');
      next.delete('request_id');
      next.delete('session_id');
      setSearchParams(next, { replace: true });
    };

    if (promoStatus === 'cancelled') {
      showToast('Promotion payment was cancelled. Your request remains pending payment.', 'info');
      clearParams();
      return;
    }

    if (promoStatus === 'success' && sessionId) {
      const matchedReq = requests.find((r) => r.id === requestId);
      if (!matchedReq) return;
      if (matchedReq.paymentStatus === 'verified' || matchedReq.paymentStatus === 'payment_verification') {
        clearParams();
        return;
      }

      setPayingRequestId(requestId);
      verifyPromotionPayment({
        requestId,
        sessionId,
        provider: 'stripe',
      })
        .then(async (verified) => {
          if (!verified.firestoreUpdated) {
            await submitPromotionPaymentForVerification({
              requestId: matchedReq.id,
              sellerId: firebaseUser.uid,
              sellerName: profile.storeName || profile.fullName || 'Seller',
              productId: matchedReq.productId,
              productName: matchedReq.productName,
              packageId: matchedReq.packageId,
              amountPoisha: matchedReq.amount,
              transactionId: verified.transactionId,
              sessionId: verified.sessionId,
              paymentProvider: 'stripe',
              isTestPayment: verified.isTestPayment,
            });
          }
          showToast(
            'Payment verified! Your promotion request is now awaiting Admin review and approval.',
            'success',
          );
        })
        .catch((err) => {
          showToast(err instanceof Error ? err.message : 'Unable to verify Stripe payment.', 'error');
        })
        .finally(() => {
          setPayingRequestId(null);
          clearParams();
        });
    }
  }, [searchParams, requests, firebaseUser, profile, setSearchParams, showToast]);

  const featuredByProductId = useMemo(() => {
    const map = new Map<string, FeaturedProduct>();
    featuredList.forEach((fp) => map.set(fp.productId, fp));
    return map;
  }, [featuredList]);

  const selectedProduct = products.find((p) => p.id === selectedProductId);
  const selectedPackage = getPromotionPackageById(selectedPackageId) || PROMOTION_PACKAGES[0];

  const handleStartCheckoutForRequest = async (req: PromotionRequest) => {
    setPayingRequestId(req.id);
    try {
      const session = await createPromotionCheckout({
        requestId: req.id,
        productId: req.productId,
        packageId: req.packageId,
      });

      if (session.mode === 'stripe' && session.checkoutUrl) {
        window.location.href = session.checkoutUrl;
        return;
      }

      if (session.mode === 'test_sandbox' && session.challengeSignature) {
        setTestCardConsent(false);
        setTestModal({
          request: req,
          sessionId: session.sessionId,
          challengeSignature: session.challengeSignature,
          expiresAt: session.expiresAt,
          pkg: session.package,
        });
        return;
      }

      showToast('Unable to launch checkout session. Please try again.', 'error');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start promotion payment.', 'error');
    } finally {
      setPayingRequestId(null);
    }
  };

  const handleCreateRequestAndPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (!firebaseUser.emailVerified) {
      showToast('Please verify your email address before requesting a promotion.', 'info');
      return;
    }
    if (!selectedProduct) {
      showToast('Select an active product to promote.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createPromotionRequest({
        sellerId: firebaseUser.uid,
        sellerName: profile.storeName || profile.fullName || 'VentureSphere Seller',
        product: selectedProduct,
        pkg: selectedPackage,
      });
      showToast('Promotion request created. Complete payment to submit for Admin approval.', 'info');
      await handleStartCheckoutForRequest(created);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create promotion request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmTestPayment = async () => {
    if (!testModal || !firebaseUser || !profile) return;
    if (!testCardConsent) {
      showToast('Confirm the test payment acknowledgment box first.', 'info');
      return;
    }

    setConfirmingTestPay(true);
    try {
      const verified = await verifyPromotionPayment({
        requestId: testModal.request.id,
        sessionId: testModal.sessionId,
        provider: 'test_sandbox',
        challengeSignature: testModal.challengeSignature,
        confirmTestPayment: true,
      });

      if (!verified.firestoreUpdated) {
        await submitPromotionPaymentForVerification({
          requestId: testModal.request.id,
          sellerId: firebaseUser.uid,
          sellerName: profile.storeName || profile.fullName || 'VentureSphere Seller',
          productId: testModal.request.productId,
          productName: testModal.request.productName,
          packageId: testModal.request.packageId,
          amountPoisha: testModal.request.amount,
          transactionId: verified.transactionId,
          sessionId: verified.sessionId,
          paymentProvider: 'test_sandbox',
          isTestPayment: true,
        });
      }

      setTestModal(null);
      showToast(
        'Test payment verified by server and submitted for Admin approval. It will NOT appear on the homepage until Admin approves it.',
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Test payment verification failed.', 'error');
    } finally {
      setConfirmingTestPay(false);
    }
  };

  const handleCancelUnpaid = async () => {
    if (!deleteTarget) return;
    try {
      await cancelUnpaidPromotionRequest(deleteTarget.id);
      showToast('Unpaid promotion request cancelled.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel request.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            Premium Promotion Requests
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Apply for Featured Products placement on the VentureSphere homepage and main Marketplace.
          </p>
        </div>
        {firebaseUser && (
          <Link
            to={`/sellers/${firebaseUser.uid}`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#151D2E] border border-slate-700 hover:border-[#3478F6] text-xs font-medium text-[#F8FAFC] whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#3478F6]" />
            View My Storefront Portal
          </Link>
        )}
      </div>

      {/* Clear Governance Notice */}
      <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#3478F6] shrink-0 mt-0.5" />
        <div className="text-xs text-[#94A3B8] leading-relaxed space-y-1">
          <p className="text-[#F8FAFC] font-medium">Admin-Reviewed Featured Placement Policy</p>
          <p>
            Free product listings appear exclusively in your dedicated Seller Storefront Portal. Completing a paid promotion request makes your product eligible for Admin review—payment alone never automatically publishes a product to the homepage Featured Products section.
          </p>
        </div>
      </div>

      {/* Create New Promotion Request Form */}
      <form
        onSubmit={handleCreateRequestAndPay}
        className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-6"
      >
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Request Featured Placement</h2>
          <p className="text-xs text-[#94A3B8]">
            Choose one of your active products and select a promotion duration package in BDT.
          </p>
        </div>

        {products.length === 0 ? (
          <div className="rounded-lg bg-[#111827] border border-slate-800 p-4 text-sm text-[#94A3B8] flex items-center justify-between gap-4">
            <span>You need at least one active product before requesting featured promotion.</span>
            <Link
              to="/dashboard/seller/products"
              className="px-3.5 py-2 rounded-lg bg-[#6654F1] text-white text-xs font-medium whitespace-nowrap"
            >
              Add Product
            </Link>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <label htmlFor="promo-product" className="text-xs font-medium text-[#94A3B8]">
                Select Active Product
              </label>
              <select
                id="promo-product"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                required
                className="w-full max-w-xl rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatCurrency(p.price, p.currency)}
                    {featuredByProductId.has(p.id) ? ' (Currently Featured)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-[#94A3B8]">Choose Promotion Package (BDT)</span>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {PROMOTION_PACKAGES.map((pkg) => {
                  const isSelected = pkg.id === selectedPackageId;
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => setSelectedPackageId(pkg.id)}
                      className={`text-left rounded-xl border p-4 transition-colors space-y-2 ${
                        isSelected
                          ? 'bg-[#6654F1]/15 border-[#6654F1] text-[#F8FAFC]'
                          : 'bg-[#111827] border-slate-800 text-[#94A3B8] hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-semibold text-[#F8FAFC]">{pkg.name}</div>
                        <span className="font-mono-tabular text-sm font-bold text-[#10B981] shrink-0">
                          {formatCurrency(pkg.amountPoisha, 'BDT')}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[#94A3B8]">{pkg.description}</p>
                      <div className="text-[11px] text-[#3478F6] font-medium">
                        {pkg.durationDays} days duration
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-800">
              <div className="text-xs text-[#94A3B8]">
                Total Due:{' '}
                <span className="font-mono-tabular text-sm font-bold text-[#F8FAFC]">
                  {formatCurrency(selectedPackage.amountPoisha, 'BDT')}
                </span>{' '}
                · Reviewed by Admin after payment verification
              </div>
              <button
                type="submit"
                disabled={submitting || !selectedProduct}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Preparing Checkout...
                  </>
                ) : (
                  <>
                    <CreditCard className="w-4 h-4" />
                    Submit Request &amp; Proceed to Payment
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </form>

      {/* Active Featured Products (Read-Only Summary) */}
      {featuredList.length > 0 && (
        <div className="rounded-xl bg-[#151D2E] border border-amber-500/30 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#F8FAFC] flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
            Currently Featured on Homepage (Read-Only)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {featuredList.map((fp) => (
              <div
                key={fp.id}
                className="rounded-lg bg-[#111827] border border-slate-800 p-4 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#F8FAFC] truncate">{fp.productName}</div>
                  <div className="text-xs text-[#94A3B8] mt-0.5">
                    Ends {formatDateLabel(fp.promotionEnd)} · {fp.viewCount} views · {fp.clickCount} clicks
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-[11px] font-medium text-amber-400 shrink-0">
                  <CheckCircle2 className="w-3 h-3" />
                  Live
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Request History Table */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-[#F8FAFC]">My Promotion Request History</h2>
        {loading ? (
          <div className="h-32 rounded-xl bg-[#151D2E] border border-slate-800 animate-pulse" />
        ) : requests.length === 0 ? (
          <EmptyState
            title="No promotion requests yet"
            description="Submit a promotion request above to apply for homepage Featured Products placement."
            icon={<Clock className="w-5 h-5" />}
          />
        ) : (
          <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
                <tr>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">Package</th>
                  <th className="px-4 py-3 font-medium text-right">Fee (BDT)</th>
                  <th className="px-4 py-3 font-medium">Payment</th>
                  <th className="px-4 py-3 font-medium">Review Status</th>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {requests.map((req) => (
                  <tr key={req.id} className="hover:bg-[#111827]/50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#111827] shrink-0">
                          <ResilientImage src={req.productImage} alt={req.productName} label={req.productName} />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-[#F8FAFC] truncate max-w-[200px]">
                            {req.productName}
                          </div>
                          <div className="text-xs text-[#94A3B8]">{formatDateLabel(req.createdAt)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs text-[#F8FAFC] font-medium">{req.packageName}</div>
                      <div className="text-[11px] text-[#94A3B8]">{req.durationDays} days</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-[#F8FAFC]">
                      {formatCurrency(req.amount, req.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-1">
                        <StatusText status={req.paymentStatus} />
                        {req.isTestPayment && (
                          <div className="text-[10px] text-amber-400">Test mode payment</div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-1">
                        <StatusText status={PROMOTION_STATUS_LABELS[req.approvalStatus] ? req.approvalStatus : req.approvalStatus} />
                        {req.rejectionReason && (
                          <div className="text-[11px] text-[#EF4444] max-w-[220px] flex items-start gap-1">
                            <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                            <span>{req.rejectionReason}</span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono-tabular text-[#94A3B8]">
                      {req.transactionId ? req.transactionId.slice(0, 18) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {req.paymentStatus === 'pending' && req.approvalStatus === 'pending_payment' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={payingRequestId === req.id}
                            onClick={() => void handleStartCheckoutForRequest(req)}
                            className="px-3 py-1.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-xs font-medium disabled:opacity-50"
                          >
                            {payingRequestId === req.id ? 'Loading...' : 'Pay Now'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(req)}
                            aria-label="Cancel unpaid request"
                            className="p-1.5 rounded-lg border border-slate-700 text-[#94A3B8] hover:text-[#EF4444] hover:border-[#EF4444]/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[#94A3B8]">
                          {PROMOTION_STATUS_LABELS[req.approvalStatus] || req.approvalStatus}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Clearly-Labeled Test Payment Modal (HMAC-SHA256 Server Verified) */}
      {testModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl bg-[#151D2E] border border-amber-500/40 p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                  Test Payment Checkout
                </div>
                <h3 className="text-lg font-bold text-[#F8FAFC] mt-0.5">{testModal.pkg.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setTestModal(null)}
                className="p-1 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC]"
                aria-label="Close test payment modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-200 leading-relaxed">
              Stripe live/test credentials are not configured in this preview environment. This flow uses a server-signed HMAC-SHA256 test challenge receipt to simulate payment verification. No real money is charged, and the product still requires manual Admin approval before appearing as Featured.
            </div>

            <div className="rounded-lg bg-[#111827] border border-slate-800 p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#94A3B8]">Product</span>
                <span className="text-[#F8FAFC] font-medium truncate max-w-[200px]">
                  {testModal.request.productName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#94A3B8]">Promotion Amount</span>
                <span className="font-mono-tabular font-bold text-[#10B981]">
                  {formatCurrency(testModal.request.amount, 'BDT')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#94A3B8]">Session ID</span>
                <span className="font-mono-tabular text-[#94A3B8]">
                  {testModal.sessionId.slice(0, 20)}...
                </span>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#94A3B8] cursor-pointer">
              <input
                type="checkbox"
                checked={testCardConsent}
                onChange={(e) => setTestCardConsent(e.target.checked)}
                className="mt-0.5 rounded border-slate-700 bg-[#111827] text-[#6654F1]"
              />
              <span>
                I understand this is a clearly-labeled test payment for Admin verification and does not automatically feature my product.
              </span>
            </label>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setTestModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-700 text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmingTestPay || !testCardConsent}
                onClick={() => void handleConfirmTestPayment()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-xs font-semibold disabled:opacity-50"
              >
                {confirmingTestPay ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Verifying Receipt...
                  </>
                ) : (
                  'Confirm Test Payment'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Cancel unpaid promotion request?"
        description="This removes the unpaid request. Your product will remain active inside your Seller Portal."
        confirmLabel="Cancel Request"
        destructive
        onConfirm={() => void handleCancelUnpaid()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
