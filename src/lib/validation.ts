import { format, formatDistanceToNow } from 'date-fns';
import { z } from 'zod';
import {
  CURRENCY_CODE,
  CURRENCY_SYMBOL,
  formatBdtFromPoisha,
  formatRecordBdt,
  normalizeToPoisha,
  poishaToTaka,
  takaToPoisha,
} from '../../shared/currency.ts';

export {
  CURRENCY_CODE,
  CURRENCY_SYMBOL,
  formatBdtFromPoisha,
  formatRecordBdt,
  normalizeToPoisha,
  poishaToTaka,
  takaToPoisha,
};

export function sanitizeExternalUrl(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/api/media/') ||
    trimmed.startsWith('/api/uploads/')
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function isLegacyEphemeralUploadUrl(url?: string | null): boolean {
  return Boolean(url && url.trim().startsWith('/api/uploads/'));
}

/**
 * Formats stored monetary figures into Bangladeshi Taka (৳).
 * Supports both modern BDT poisha values and legacy non-BDT records safely.
 */
export function formatCurrency(amount: number, currency?: string): string {
  return formatRecordBdt(amount, currency);
}

export function toJsDate(ts: unknown): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return ts;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate();
  }
  if (typeof ts === 'number' || typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatDateLabel(ts: unknown): string {
  const d = toJsDate(ts);
  if (!d) return 'Just now';
  return format(d, 'MMM d, yyyy');
}

export function formatRelativeTime(ts: unknown): string {
  const d = toJsDate(ts);
  if (!d) return 'Just now';
  return formatDistanceToNow(d, { addSuffix: true });
}

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your full name (at least 2 characters)').max(120),
    email: z.string().trim().email('Enter a valid email address').max(160),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128),
    confirmPassword: z.string(),
    role: z.enum(['customer', 'seller', 'entrepreneur', 'investor']),
    acceptTerms: z.literal(true, {
      message: 'You must accept the Terms and Conditions',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const productFormSchema = z.object({
  name: z.string().trim().min(2, 'Product name must be at least 2 characters').max(140),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(3000),
  category: z.string().trim().min(1, 'Select a category').max(80),
  priceTaka: z.number().min(1, 'Price must be at least ৳ 1').max(10000000),
  stock: z.number().int().min(0, 'Stock cannot be negative').max(1000000),
  imageUrl: z.string().trim().max(800).optional(),
  brand: z.string().trim().max(120).optional(),
  sku: z.string().trim().max(80).optional(),
  shippingInfo: z.string().trim().max(400).optional(),
  sourceUrl: z.string().trim().max(800).optional(),
  sourceType: z.enum(['manual', 'url_import']).default('manual'),
  status: z.enum(['active', 'draft', 'out_of_stock']),
});

export const startupFormSchema = z.object({
  name: z.string().trim().min(2, 'Startup name must be at least 2 characters').max(140),
  shortDescription: z.string().trim().min(10, 'Short description must be at least 10 characters').max(320),
  fullDescription: z.string().trim().min(20, 'Full description must be at least 20 characters').max(4000),
  industry: z.string().trim().min(1, 'Select an industry').max(80),
  businessStage: z.enum(['Idea', 'MVP', 'Pre-Seed', 'Seed', 'Series A', 'Growth']),
  fundingTarget: z.number().min(0).max(1000000000),
  fundingRaised: z.number().min(0).max(1000000000),
  fundingStatus: z.enum(['Bootstrapped', 'Raising', 'Committed', 'Closed']),
  businessModel: z.string().trim().min(5, 'Describe your business model').max(1000),
  pitchSummary: z.string().trim().min(10, 'Provide a concise pitch summary').max(2000),
  logoUrl: z.string().trim().max(800).optional(),
  coverImage: z.string().trim().max(800).optional(),
  status: z.enum(['active', 'draft']),
});

export const shippingAddressSchema = z.object({
  fullName: z.string().trim().min(2, 'Recipient name is required').max(120),
  phone: z.string().trim().min(6, 'Valid phone number is required').max(30),
  line1: z.string().trim().min(4, 'Street address is required').max(200),
  city: z.string().trim().min(2, 'City / District is required').max(100),
  country: z.string().trim().min(2, 'Country is required').max(100),
  postalCode: z.string().trim().min(2, 'Postal code is required').max(30),
});

export const contactFormSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().trim().email('Enter a valid email address').max(160),
  subject: z.string().trim().min(2, 'Subject is required').max(160),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(3000),
});
