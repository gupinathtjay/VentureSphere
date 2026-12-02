export const CURRENCY_CODE = 'BDT' as const;
export const CURRENCY_SYMBOL = '৳' as const;
export const CURRENCY_UNIT = 'poisha' as const;

/**
 * Converts a Bangladeshi Taka amount (e.g., 1500.5) into integer poisha (150050).
 */
export function takaToPoisha(taka: number): number {
  const num = Number(taka);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

/**
 * Converts integer poisha (e.g., 150000) into Taka (1500).
 */
export function poishaToTaka(poisha: number): number {
  const num = Number(poisha);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num) / 100;
}

/**
 * Normalizes stored amounts safely for backward compatibility:
 * - New records with currency === 'BDT' store integer poisha directly.
 * - Legacy pre-upgrade records without currency or non-BDT currency store base unit amounts;
 *   those are converted into integer poisha for consistent BDT display/calculation.
 */
export function normalizeToPoisha(amount: number, currency?: string): number {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (currency === CURRENCY_CODE) {
    return Math.round(num);
  }
  return Math.round(num * 100);
}

/**
 * Formats integer poisha as Bangladeshi Taka (e.g., "৳ 1,500", "৳ 12,999", "৳ 1,500.50")
 * using Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT' }).
 */
export function formatBdtFromPoisha(
  poisha: number,
  options?: { forceDecimals?: boolean },
): string {
  const safePoisha = Number.isFinite(Number(poisha)) ? Math.round(Number(poisha)) : 0;
  const taka = safePoisha / 100;
  const hasRemainder = Math.abs(safePoisha % 100) !== 0;
  const fractionDigits = options?.forceDecimals || hasRemainder ? 2 : 0;

  const formatted = new Intl.NumberFormat('en-BD', {
    style: 'currency',
    currency: 'BDT',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(taka);

  // Normalize ICU prefix ("BDT 1,500" or "৳1,500") into consistent "৳ 1,500"
  return formatted.replace(/^(?:BDT|৳)\s*/i, `${CURRENCY_SYMBOL} `);
}

/**
 * Normalizes any record's monetary amount + currency and formats it as BDT.
 */
export function formatRecordBdt(amount: number, currency?: string): string {
  return formatBdtFromPoisha(normalizeToPoisha(amount, currency));
}

export interface CheckoutBreakdownPoisha {
  subtotal: number;
  shippingFee: number;
  discount: number;
  tax: number;
  total: number;
}

/**
 * Performs integer-only poisha calculations to avoid floating-point errors.
 */
export function calculateCheckoutTotalsPoisha(params: {
  items: Array<{ unitPricePoisha: number; quantity: number }>;
  shippingFeeFlatPoisha: number;
  freeShippingThresholdPoisha: number;
  discountPoisha?: number;
  taxPercent?: number;
}): CheckoutBreakdownPoisha {
  let subtotal = 0;
  for (const item of params.items) {
    const unit = Math.max(0, Math.round(Number(item.unitPricePoisha || 0)));
    const qty = Math.max(0, Math.floor(Number(item.quantity || 0)));
    subtotal += unit * qty;
  }

  const shippingFee =
    subtotal === 0
      ? 0
      : subtotal >= Math.max(0, Math.round(params.freeShippingThresholdPoisha))
        ? 0
        : Math.max(0, Math.round(params.shippingFeeFlatPoisha));

  const rawDiscount = Math.max(0, Math.round(Number(params.discountPoisha || 0)));
  const discount = Math.min(subtotal, rawDiscount);
  const taxableBase = Math.max(0, subtotal - discount);
  const taxRate = Math.max(0, Number(params.taxPercent || 0));
  const tax = taxRate > 0 ? Math.round((taxableBase * taxRate) / 100) : 0;
  const total = Math.max(0, taxableBase + shippingFee + tax);

  return {
    subtotal,
    shippingFee,
    discount,
    tax,
    total,
  };
}
