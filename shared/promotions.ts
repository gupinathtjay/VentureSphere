import type { PromotionPackage } from './types.ts';

export const PROMOTION_PACKAGES: readonly PromotionPackage[] = [
  {
    id: 'pkg_spotlight_7d',
    name: 'Spotlight Banner (7 Days)',
    description: 'Featured placement on the VentureSphere homepage carousel and main Marketplace Featured section for 7 days.',
    durationDays: 7,
    amountPoisha: 50000, // ৳ 500
    priorityHint: 'Ideal for product launches and flash offers.',
  },
  {
    id: 'pkg_featured_14d',
    name: 'Featured Marketplace (14 Days)',
    description: 'Two full weeks of Admin-curated visibility on the homepage and Marketplace Featured showcase.',
    durationDays: 14,
    amountPoisha: 90000, // ৳ 900
    priorityHint: 'Balanced reach for growing stores.',
  },
  {
    id: 'pkg_premium_30d',
    name: 'Premium Showcase (30 Days)',
    description: 'A full month of featured promotion eligibility across VentureSphere homepage and main Marketplace.',
    durationDays: 30,
    amountPoisha: 160000, // ৳ 1,600
    priorityHint: 'Best value for flagship products.',
  },
] as const;

export function getPromotionPackageById(packageId: string): PromotionPackage | undefined {
  return PROMOTION_PACKAGES.find((pkg) => pkg.id === packageId);
}

/**
 * Returns whether a featured product record is currently live (active and within its start/end window).
 */
export function isFeaturedProductCurrentlyActive(
  record: {
    isActive: boolean;
    promotionStart: unknown;
    promotionEnd: unknown;
  },
  nowMs: number = Date.now(),
): boolean {
  if (!record.isActive) return false;
  const startMs = toEpochMs(record.promotionStart);
  const endMs = toEpochMs(record.promotionEnd);
  if (startMs !== null && nowMs < startMs) return false;
  if (endMs !== null && nowMs > endMs) return false;
  return true;
}

export function isFeaturedProductExpired(
  record: { promotionEnd: unknown },
  nowMs: number = Date.now(),
): boolean {
  const endMs = toEpochMs(record.promotionEnd);
  return endMs !== null && nowMs > endMs;
}

export function toEpochMs(ts: unknown): number | null {
  if (!ts) return null;
  if (ts instanceof Date) return Number.isNaN(ts.getTime()) ? null : ts.getTime();
  if (typeof ts === 'number') return Number.isFinite(ts) ? ts : null;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof ts === 'object' && ts !== null) {
    if ('toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      const d = (ts as { toDate: () => Date }).toDate();
      return Number.isNaN(d.getTime()) ? null : d.getTime();
    }
    if ('seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
      return (ts as { seconds: number }).seconds * 1000;
    }
  }
  return null;
}

export const PROMOTION_STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Pending Payment',
  payment_verification: 'Payment Verification',
  pending_admin_approval: 'Pending Admin Approval',
  approved: 'Approved',
  rejected: 'Rejected',
  expired: 'Expired',
  removed: 'Removed',
  pending: 'Pending',
  verified: 'Verified',
  failed: 'Failed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};
