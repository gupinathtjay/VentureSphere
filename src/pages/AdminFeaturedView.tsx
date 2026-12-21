import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Edit2,
  ExternalLink,
  Eye,
  Loader2,
  Package,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  PROMOTION_STATUS_LABELS,
  isFeaturedProductCurrentlyActive,
  isFeaturedProductExpired,
  toEpochMs,
} from '../../shared/promotions.ts';
import type {
  FeaturedProduct,
  Product,
  PromotionPayment,
  PromotionRequest,
} from '../../shared/types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { EmptyState, StatusText } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { formatCurrency, formatDateLabel } from '../lib/validation.ts';
import {
  adminApprovePromotionRequest,
  adminRejectPromotionRequest,
  adminVerifyPromotionPayment,
  createFeaturedProductAdmin,
  deleteFeaturedProductAdmin,
  subscribeAllFeaturedProductsAdmin,
  subscribeAllProductsAdmin,
  subscribeAllPromotionPaymentsAdmin,
  subscribeAllPromotionRequestsAdmin,
  updateFeaturedProductAdmin,
} from '../services/firestoreService.ts';
import {
  checkPromotionReceiptAdmin,
  verifyAdminApprovalGuard,
  type CheckPromoReceiptResponse,
} from '../services/promotionApiService.ts';

type AdminTab = 'products' | 'featured' | 'requests' | 'payments' | 'analytics';

function toDateInputValue(ts: unknown, fallbackDaysAhead = 0): string {
  const ms = toEpochMs(ts);
  const d = ms ? new Date(ms) : new Date(Date.now() + fallbackDaysAhead * 86400000);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getFeaturedStateLabel(fp: FeaturedProduct): { label: string; color: string } {
  if (!fp.isActive) return { label: 'Inactive', color: 'text-[#94A3B8]' };
  if (isFeaturedProductExpired(fp)) return { label: 'Expired', color: 'text-[#EF4444]' };
  const startMs = toEpochMs(fp.promotionStart);
  if (startMs && startMs > Date.now()) return { label: 'Scheduled', color: 'text-amber-400' };
  return { label: 'Live', color: 'text-[#10B981]' };
}

export function AdminFeaturedView() {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('featured');
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [featuredProducts, setFeaturedProducts] = useState<FeaturedProduct[]>([]);
  const [requests, setRequests] = useState<PromotionRequest[]>([]);
  const [payments, setPayments] = useState<PromotionPayment[]>([]);

  // Filters
  const [prodSearch, setProdSearch] = useState('');
  const [prodCategory, setProdCategory] = useState('All');
  const [prodStatus, setProdStatus] = useState('All');
  const [reqFilter, setReqFilter] = useState('All');

  // Direct Promote / Edit Featured Modal
  const [promoteModalProduct, setPromoteModalProduct] = useState<Product | null>(null);
  const [promoteRequest, setPromoteRequest] = useState<PromotionRequest | null>(null);
  const [editingFeatured, setEditingFeatured] = useState<FeaturedProduct | null>(null);
  const [startDate, setStartDate] = useState(() => toDateInputValue(null, 0));
  const [endDate, setEndDate] = useState(() => toDateInputValue(null, 7));
  const [displayOrder, setDisplayOrder] = useState(0);
  const [isActiveToggle, setIsActiveToggle] = useState(true);
  const [savingModal, setSavingModal] = useState(false);

  // Remove confirmation
  const [removeTarget, setRemoveTarget] = useState<FeaturedProduct | null>(null);

  // Reject Modal
  const [rejectTarget, setRejectTarget] = useState<PromotionRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  // Server receipt verification cache per requestId
  const [receiptChecks, setReceiptChecks] = useState<Record<string, CheckPromoReceiptResponse>>({});
  const [checkingReceiptId, setCheckingReceiptId] = useState<string | null>(null);
  const [verifyingPaymentId, setVerifyingPaymentId] = useState<string | null>(null);

  useEffect(() => {
    const unsubP = subscribeAllProductsAdmin(setAllProducts);
    const unsubF = subscribeAllFeaturedProductsAdmin(setFeaturedProducts);
    const unsubR = subscribeAllPromotionRequestsAdmin(setRequests);
    const unsubPay = subscribeAllPromotionPaymentsAdmin(setPayments);
    return () => {
      unsubP();
      unsubF();
      unsubR();
      unsubPay();
    };
  }, []);

  const productMap = useMemo(() => {
    const m = new Map<string, Product>();
    allProducts.forEach((p) => m.set(p.id, p));
    return m;
  }, [allProducts]);

  const paymentByRequestId = useMemo(() => {
    const m = new Map<string, PromotionPayment>();
    payments.forEach((pay) => m.set(pay.requestId, pay));
    return m;
  }, [payments]);

  const featuredProductIds = useMemo(
    () => new Set(featuredProducts.filter((fp) => isFeaturedProductCurrentlyActive(fp)).map((fp) => fp.productId)),
    [featuredProducts],
  );

  const categories = useMemo(() => {
    const unique = Array.from(new Set(allProducts.map((p) => p.category))).sort();
    return ['All', ...unique];
  }, [allProducts]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (prodCategory !== 'All' && p.category !== prodCategory) return false;
      if (prodStatus !== 'All' && p.status !== prodStatus) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sellerName.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [allProducts, prodCategory, prodSearch, prodStatus]);

  const filteredRequests = useMemo(() => {
    if (reqFilter === 'All') return requests;
    return requests.filter((r) => r.approvalStatus === reqFilter);
  }, [reqFilter, requests]);

  const analytics = useMemo(() => {
    const activeCount = featuredProducts.filter((fp) => isFeaturedProductCurrentlyActive(fp)).length;
    const expiredCount = featuredProducts.filter((fp) => isFeaturedProductExpired(fp)).length;
    const pendingReqCount = requests.filter((r) =>
      ['pending_payment', 'payment_verification', 'pending_admin_approval'].includes(r.approvalStatus),
    ).length;
    const totalRevenuePoisha = payments
      .filter((p) => p.verificationStatus === 'verified')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const totalViews = featuredProducts.reduce((sum, fp) => sum + Number(fp.viewCount || 0), 0);
    const totalClicks = featuredProducts.reduce((sum, fp) => sum + Number(fp.clickCount || 0), 0);
    const chartData = featuredProducts.slice(0, 8).map((fp) => ({
      name: fp.productName.length > 16 ? `${fp.productName.slice(0, 14)}…` : fp.productName,
      Views: fp.viewCount || 0,
      Clicks: fp.clickCount || 0,
    }));

    return {
      totalFeatured: featuredProducts.length,
      activeCount,
      expiredCount,
      pendingReqCount,
      totalRevenuePoisha,
      totalViews,
      totalClicks,
      chartData,
    };
  }, [featuredProducts, payments, requests]);

  const openDirectPromote = (product: Product) => {
    setEditingFeatured(null);
    setPromoteRequest(null);
    setPromoteModalProduct(product);
    setStartDate(toDateInputValue(null, 0));
    setEndDate(toDateInputValue(null, 14));
    setDisplayOrder(featuredProducts.length);
    setIsActiveToggle(true);
  };

  const openApproveRequestModal = (req: PromotionRequest) => {
    if (req.paymentStatus !== 'verified') {
      showToast('Verify payment before approving this promotion request.', 'error');
      return;
    }
    const product = productMap.get(req.productId);
    if (!product) {
      showToast('Original product no longer exists in catalog.', 'error');
      return;
    }
    setEditingFeatured(null);
    setPromoteRequest(req);
    setPromoteModalProduct(product);
    setStartDate(toDateInputValue(null, 0));
    setEndDate(toDateInputValue(null, req.durationDays || 7));
    setDisplayOrder(featuredProducts.length);
    setIsActiveToggle(true);
  };

  const openEditFeatured = (fp: FeaturedProduct) => {
    setPromoteModalProduct(null);
    setPromoteRequest(null);
    setEditingFeatured(fp);
    setStartDate(toDateInputValue(fp.promotionStart, 0));
    setEndDate(toDateInputValue(fp.promotionEnd, 7));
    setDisplayOrder(fp.displayOrder ?? 0);
    setIsActiveToggle(fp.isActive);
  };

  const closeModal = () => {
    setPromoteModalProduct(null);
    setPromoteRequest(null);
    setEditingFeatured(null);
  };

  const handleSaveFeaturedModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const start = new Date(`${startDate}T00:00:00`);
    const end = new Date(`${endDate}T23:59:59`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      showToast('End date must be after start date.', 'error');
      return;
    }

    setSavingModal(true);
    try {
      if (editingFeatured) {
        await updateFeaturedProductAdmin(editingFeatured.id, {
          displayOrder,
          promotionStart: start,
          promotionEnd: end,
          isActive: isActiveToggle,
        });
        showToast('Featured product schedule updated.', 'success');
      } else if (promoteRequest && promoteModalProduct) {
        await verifyAdminApprovalGuard({
          requestId: promoteRequest.id,
          paymentStatus: promoteRequest.paymentStatus,
          sessionId: promoteRequest.paymentSessionId,
        });
        const paymentDoc = paymentByRequestId.get(promoteRequest.id);
        await adminApprovePromotionRequest({
          request: promoteRequest,
          product: promoteModalProduct,
          adminUid: firebaseUser.uid,
          promotionStart: start,
          promotionEnd: end,
          displayOrder,
          paymentDocId: paymentDoc?.id,
        });
        showToast('Promotion request approved and published to Featured Products.', 'success');
      } else if (promoteModalProduct) {
        await createFeaturedProductAdmin({
          adminId: firebaseUser.uid,
          product: promoteModalProduct,
          displayOrder,
          promotionStart: start,
          promotionEnd: end,
          isActive: isActiveToggle,
        });
        showToast('Product promoted to Featured Products.', 'success');
      }
      closeModal();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save featured product.', 'error');
    } finally {
      setSavingModal(false);
    }
  };

  const handleToggleActive = async (fp: FeaturedProduct) => {
    try {
      await updateFeaturedProductAdmin(fp.id, { isActive: !fp.isActive });
      showToast(fp.isActive ? 'Featured product deactivated.' : 'Featured product activated.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update status.', 'error');
    }
  };

  const handleMoveOrder = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= featuredProducts.length) return;
    const current = featuredProducts[index];
    const neighbor = featuredProducts[targetIdx];
    try {
      await Promise.all([
        updateFeaturedProductAdmin(current.id, { displayOrder: targetIdx }),
        updateFeaturedProductAdmin(neighbor.id, { displayOrder: index }),
      ]);
      showToast('Featured product priority updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reorder.', 'error');
    }
  };

  const handleRemoveFeatured = async () => {
    if (!removeTarget) return;
    try {
      await deleteFeaturedProductAdmin(removeTarget.id);
      showToast(
        'Removed from Featured Products. Original product remains available in the Seller Portal.',
        'info',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove featured product.', 'error');
    } finally {
      setRemoveTarget(null);
    }
  };

  const handleCheckReceipt = async (req: PromotionRequest) => {
    setCheckingReceiptId(req.id);
    try {
      const res = await checkPromotionReceiptAdmin({
        requestId: req.id,
        sessionId: req.paymentSessionId,
        transactionId: req.transactionId,
      });
      setReceiptChecks((prev) => ({ ...prev, [req.id]: res }));
      showToast(res.verified ? 'Server payment receipt verified!' : 'No cached server receipt found.', res.verified ? 'success' : 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to check receipt.', 'error');
    } finally {
      setCheckingReceiptId(null);
    }
  };

  const handleVerifyPayment = async (req: PromotionRequest) => {
    if (!firebaseUser) return;
    setVerifyingPaymentId(req.id);
    try {
      const paymentDoc = paymentByRequestId.get(req.id);
      await adminVerifyPromotionPayment({
        request: req,
        adminUid: firebaseUser.uid,
        paymentDocId: paymentDoc?.id,
      });
      showToast('Payment marked verified. Request is now ready for Admin approval.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to verify payment.', 'error');
    } finally {
      setVerifyingPaymentId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget || !firebaseUser) return;
    setRejecting(true);
    try {
      await adminRejectPromotionRequest({
        request: rejectTarget,
        adminUid: firebaseUser.uid,
        rejectionReason: rejectReason,
      });
      showToast('Promotion request rejected and seller notified.', 'info');
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reject request.', 'error');
    } finally {
      setRejecting(false);
    }
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'featured', label: 'Featured Products', icon: <Star className="w-4 h-4" />, count: analytics.activeCount },
    { id: 'requests', label: 'Promotion Requests', icon: <Sparkles className="w-4 h-4" />, count: analytics.pendingReqCount },
    { id: 'products', label: 'All Products', icon: <Package className="w-4 h-4" />, count: allProducts.length },
    { id: 'payments', label: 'Payment Records', icon: <CreditCard className="w-4 h-4" />, count: payments.length },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC] flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#6654F1]" />
            Featured Marketplace Management
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Admin-exclusive control over homepage Featured Products, paid promotion reviews, and priority scheduling.
          </p>
        </div>
        <Link
          to="/marketplace"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#151D2E] border border-slate-700 hover:border-[#3478F6] text-xs font-medium text-[#F8FAFC] whitespace-nowrap"
        >
          <ExternalLink className="w-3.5 h-3.5 text-[#3478F6]" />
          View Public Marketplace
        </Link>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              tab === t.id
                ? 'border-[#6654F1] text-[#F8FAFC] bg-[#151D2E]'
                : 'border-transparent text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
            {typeof t.count === 'number' && (
              <span className="font-mono-tabular px-1.5 py-0.5 rounded bg-[#111827] text-[10px] text-[#94A3B8]">
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB B: Featured Products */}
      {tab === 'featured' && (
        <div className="space-y-4">
          {featuredProducts.length === 0 ? (
            <EmptyState
              title="No featured products configured"
              description="Promote an approved product from All Products or approve a verified Promotion Request."
              icon={<Star className="w-5 h-5" />}
              action={
                <button
                  type="button"
                  onClick={() => setTab('products')}
                  className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-xs font-semibold"
                >
                  Browse All Products
                </button>
              }
            />
          ) : (
            <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Order</th>
                    <th className="px-4 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">Price (BDT)</th>
                    <th className="px-4 py-3 font-medium">Schedule</th>
                    <th className="px-4 py-3 font-medium">State</th>
                    <th className="px-4 py-3 font-medium text-right">Engagement</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {featuredProducts.map((fp, idx) => {
                    const state = getFeaturedStateLabel(fp);
                    return (
                      <tr key={fp.id} className="hover:bg-[#111827]/50">
                        <td className="px-4 py-3">
                          <div className="inline-flex items-center gap-1">
                            <span className="font-mono-tabular text-xs font-bold text-[#F8FAFC] w-6">
                              #{fp.displayOrder}
                            </span>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void handleMoveOrder(idx, -1)}
                              aria-label="Move up"
                              className="p-1 rounded bg-[#111827] border border-slate-700 text-[#94A3B8] hover:text-[#F8FAFC] disabled:opacity-30"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === featuredProducts.length - 1}
                              onClick={() => void handleMoveOrder(idx, 1)}
                              aria-label="Move down"
                              className="p-1 rounded bg-[#111827] border border-slate-700 text-[#94A3B8] hover:text-[#F8FAFC] disabled:opacity-30"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#111827] shrink-0">
                              <ResilientImage src={fp.productImage} alt={fp.productName} label={fp.productName} />
                            </div>
                            <div className="min-w-0">
                              <div className="font-medium text-[#F8FAFC] truncate max-w-[200px]">
                                {fp.productName}
                              </div>
                              <div className="text-xs text-[#94A3B8]">
                                {fp.sellerName} · {fp.productCategory}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono-tabular text-[#F8FAFC]">
                          {formatCurrency(fp.productPrice, fp.productCurrency)}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#94A3B8]">
                          <div>Start: {formatDateLabel(fp.promotionStart)}</div>
                          <div>End: {formatDateLabel(fp.promotionEnd)}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs font-semibold ${state.color}`}>{state.label}</span>
                        </td>
                        <td className="px-4 py-3 text-right text-xs font-mono-tabular text-[#94A3B8]">
                          <div>{fp.viewCount || 0} views</div>
                          <div className="text-[#3478F6]">{fp.clickCount || 0} clicks</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(fp)}
                              className="px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-medium text-[#F8FAFC] hover:bg-slate-800"
                            >
                              {fp.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditFeatured(fp)}
                              aria-label="Edit featured schedule"
                              className="p-1.5 rounded-lg border border-slate-700 text-[#94A3B8] hover:text-[#3478F6]"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRemoveTarget(fp)}
                              aria-label="Remove from featured"
                              className="p-1.5 rounded-lg border border-slate-700 text-[#94A3B8] hover:text-[#EF4444]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB C: Promotion Requests */}
      {tab === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              'All',
              'pending_payment',
              'payment_verification',
              'pending_admin_approval',
              'approved',
              'rejected',
              'expired',
              'removed',
            ].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setReqFilter(status)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  reqFilter === status
                    ? 'bg-[#6654F1] text-white'
                    : 'bg-[#151D2E] border border-slate-800 text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {status === 'All' ? 'All Requests' : PROMOTION_STATUS_LABELS[status] || status}
              </button>
            ))}
          </div>

          {filteredRequests.length === 0 ? (
            <EmptyState
              title="No promotion requests match this filter"
              description="Seller requests for paid featured placement will appear here for payment verification and Admin approval."
              icon={<Sparkles className="w-5 h-5" />}
            />
          ) : (
            <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Product / Seller</th>
                    <th className="px-4 py-3 font-medium">Package</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                    <th className="px-4 py-3 font-medium">Payment Status</th>
                    <th className="px-4 py-3 font-medium">Approval Status</th>
                    <th className="px-4 py-3 font-medium">Server Receipt</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredRequests.map((req) => {
                    const receipt = receiptChecks[req.id];
                    const isVerified = req.paymentStatus === 'verified';
                    const isFinalized = req.approvalStatus === 'approved' || req.approvalStatus === 'rejected';
                    return (
                      <tr key={req.id} className="hover:bg-[#111827]/50">
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#F8FAFC]">{req.productName}</div>
                          <div className="text-xs text-[#94A3B8]">
                            {req.sellerName} · {formatDateLabel(req.createdAt)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="text-[#F8FAFC]">{req.packageName}</div>
                          <div className="text-[#94A3B8]">{req.durationDays} days</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular text-[#F8FAFC]">
                          {formatCurrency(req.amount, req.currency)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            <StatusText status={req.paymentStatus} />
                            {req.isTestPayment && (
                              <div className="text-[10px] text-amber-400">Test mode</div>
                            )}
                            {req.transactionId && (
                              <div className="text-[10px] font-mono-tabular text-[#94A3B8]">
                                {req.transactionId.slice(0, 18)}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusText status={req.approvalStatus} />
                          {req.rejectionReason && (
                            <div className="text-[11px] text-[#EF4444] mt-1 max-w-[180px]">
                              {req.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {receipt ? (
                            <div className={receipt.verified ? 'text-[#10B981]' : 'text-amber-400'}>
                              <div className="font-medium">
                                {receipt.verified ? 'Verified Receipt' : 'Not Cached'}
                              </div>
                              <div className="text-[10px] text-[#94A3B8] max-w-[170px]">{receipt.note}</div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={checkingReceiptId === req.id}
                              onClick={() => void handleCheckReceipt(req)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#111827] border border-slate-700 text-[11px] text-[#3478F6] hover:border-[#3478F6] disabled:opacity-50"
                            >
                              {checkingReceiptId === req.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Eye className="w-3 h-3" />
                              )}
                              Check Receipt
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                            {!isVerified && req.paymentStatus === 'payment_verification' && (
                              <button
                                type="button"
                                disabled={verifyingPaymentId === req.id}
                                onClick={() => void handleVerifyPayment(req)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981] text-[11px] font-semibold hover:bg-[#10B981]/25 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Confirm Payment
                              </button>
                            )}
                            {!isFinalized && (
                              <>
                                <button
                                  type="button"
                                  disabled={!isVerified}
                                  title={!isVerified ? 'Payment must be verified before approval' : 'Approve & Feature'}
                                  onClick={() => openApproveRequestModal(req)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-[11px] font-semibold disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  Approve &amp; Feature
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectTarget(req);
                                    setRejectReason('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#EF4444]/40 text-[#EF4444] text-[11px] font-medium hover:bg-[#EF4444]/10"
                                >
                                  <XCircle className="w-3 h-3" />
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB A: All Products */}
      {tab === 'products' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-6 relative">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
              <input
                type="search"
                value={prodSearch}
                onChange={(e) => setProdSearch(e.target.value)}
                placeholder="Search seller, product name, or category..."
                className="w-full rounded-lg bg-[#111827] border border-slate-700 pl-10 pr-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={prodCategory}
                onChange={(e) => setProdCategory(e.target.value)}
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All Categories' : c}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <select
                value={prodStatus}
                onChange={(e) => setProdStatus(e.target.value)}
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
              >
                <option value="All">All Statuses</option>
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
                <tr>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">Seller</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium text-right">Price (BDT)</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Featured Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredProducts.map((p) => {
                  const isFeatured = featuredProductIds.has(p.id);
                  return (
                    <tr key={p.id} className="hover:bg-[#111827]/50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#111827] shrink-0">
                            <ResilientImage src={p.images[0]} alt={p.name} label={p.name} />
                          </div>
                          <span className="font-medium text-[#F8FAFC] truncate max-w-[220px]">
                            {p.name}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <Link to={`/sellers/${p.sellerId}`} className="text-[#3478F6] hover:underline">
                          {p.sellerName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#94A3B8]">{p.category}</td>
                      <td className="px-4 py-3 text-right font-mono-tabular text-[#F8FAFC]">
                        {formatCurrency(p.price, p.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={p.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isFeatured ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-[11px] font-medium text-amber-400">
                            <Star className="w-3 h-3 fill-amber-400" />
                            Currently Featured
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={p.status !== 'active'}
                            onClick={() => openDirectPromote(p)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-xs font-semibold disabled:opacity-40"
                          >
                            <Star className="w-3.5 h-3.5" />
                            Promote to Featured
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB D: Payment Records */}
      {tab === 'payments' && (
        <div className="space-y-4">
          {payments.length === 0 ? (
            <EmptyState
              title="No promotion payment records yet"
              description="Verified and pending promotion payment transactions will appear here."
              icon={<CreditCard className="w-5 h-5" />}
            />
          ) : (
            <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Transaction ID</th>
                    <th className="px-4 py-3 font-medium">Seller / Product</th>
                    <th className="px-4 py-3 font-medium">Method</th>
                    <th className="px-4 py-3 font-medium text-right">Amount (BDT)</th>
                    <th className="px-4 py-3 font-medium">Mode</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {payments.map((pay) => (
                    <tr key={pay.id} className="hover:bg-[#111827]/50">
                      <td className="px-4 py-3 font-mono-tabular text-xs text-[#F8FAFC]">
                        {pay.transactionId}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-[#F8FAFC]">{pay.productName}</div>
                        <div className="text-[11px] text-[#94A3B8]">{pay.sellerName}</div>
                      </td>
                      <td className="px-4 py-3 text-xs uppercase text-[#94A3B8]">{pay.paymentMethod}</td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-[#10B981]">
                        {formatCurrency(pay.amount, pay.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            pay.isTestPayment
                              ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                              : 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
                          }`}
                        >
                          {pay.isTestPayment ? 'TEST' : 'LIVE'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={pay.verificationStatus} />
                      </td>
                      <td className="px-4 py-3 text-xs text-[#94A3B8]">{formatDateLabel(pay.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB E: Analytics */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
              <div className="text-xs text-[#94A3B8]">Total Featured</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#F8FAFC]">
                {analytics.totalFeatured}
              </div>
              <div className="text-[11px] text-[#10B981] mt-1">{analytics.activeCount} live now</div>
            </div>
            <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
              <div className="text-xs text-[#94A3B8]">Pending Requests</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-amber-400">
                {analytics.pendingReqCount}
              </div>
              <div className="text-[11px] text-[#94A3B8] mt-1">{analytics.expiredCount} expired</div>
            </div>
            <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
              <div className="text-xs text-[#94A3B8]">Verified Promo Revenue</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#10B981]">
                {formatCurrency(analytics.totalRevenuePoisha, 'BDT')}
              </div>
              <div className="text-[11px] text-[#94A3B8] mt-1">From verified payments</div>
            </div>
            <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
              <div className="text-xs text-[#94A3B8]">Featured Engagement</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#3478F6]">
                {analytics.totalClicks} clicks
              </div>
              <div className="text-[11px] text-[#94A3B8] mt-1">{analytics.totalViews} impressions</div>
            </div>
          </div>

          <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6">
            <h2 className="text-sm font-semibold text-[#F8FAFC] mb-4">
              Featured Product Impressions vs Clicks
            </h2>
            {analytics.chartData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-xs text-[#94A3B8]">
                No featured product performance data yet.
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#111827',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F8FAFC',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Views" fill="#6654F1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Clicks" fill="#3478F6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Promote / Approve / Edit Featured Modal */}
      {(promoteModalProduct || editingFeatured) && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
          <form
            onSubmit={handleSaveFeaturedModal}
            className="w-full max-w-md rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6654F1]">
                  {editingFeatured
                    ? 'Edit Featured Schedule'
                    : promoteRequest
                      ? 'Approve Paid Promotion'
                      : 'Admin Direct Feature'}
                </div>
                <h3 className="text-lg font-bold text-[#F8FAFC] mt-0.5">
                  {editingFeatured?.productName || promoteModalProduct?.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-1 text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#94A3B8]" htmlFor="feat-start">
                  Start Date
                </label>
                <input
                  id="feat-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#94A3B8]" htmlFor="feat-end">
                  Expiration Date
                </label>
                <input
                  id="feat-end"
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#94A3B8]" htmlFor="feat-order">
                Display Priority Order (0 = first)
              </label>
              <input
                id="feat-order"
                type="number"
                min={0}
                max={10000}
                required
                value={displayOrder}
                onChange={(e) => setDisplayOrder(Number(e.target.value))}
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] font-mono-tabular"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#F8FAFC] cursor-pointer">
              <input
                type="checkbox"
                checked={isActiveToggle}
                onChange={(e) => setIsActiveToggle(e.target.checked)}
                className="rounded border-slate-700 bg-[#111827] text-[#6654F1]"
              />
              <span>Active (visible on homepage &amp; Marketplace when within date range)</span>
            </label>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-lg border border-slate-700 text-xs font-medium text-[#94A3B8]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-xs font-semibold disabled:opacity-60"
              >
                {savingModal && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingFeatured ? 'Save Changes' : 'Publish Featured'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Request Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#F8FAFC]">Reject Promotion Request</h3>
            <p className="text-xs text-[#94A3B8]">
              Rejecting request for <span className="text-[#F8FAFC] font-medium">{rejectTarget.productName}</span>. The seller will be notified with your reason.
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Optional rejection reason..."
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
            />
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-700 text-xs font-medium text-[#94A3B8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rejecting}
                onClick={() => void handleConfirmReject()}
                className="px-4 py-2 rounded-lg bg-[#EF4444] hover:bg-red-500 text-white text-xs font-semibold disabled:opacity-60"
              >
                {rejecting ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove from Featured Products?"
        description="This removes the product from the homepage and main Marketplace Featured showcase. The original product stays active inside its Seller Portal."
        confirmLabel="Remove Featured"
        destructive
        onConfirm={() => void handleRemoveFeatured()}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}
