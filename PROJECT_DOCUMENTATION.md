# VentureSphere — Complete Project & Upgrade Documentation

**Tagline:** *Connecting Ideas, Empowering Entrepreneurs, Building the Future.*

---

## 1. Project Overview

VentureSphere is a unified full-stack business ecosystem connecting **Customers**, **Sellers**, **Entrepreneurs**, **Investors**, and **Administrators** in one authenticated platform. Rather than rebuilding from scratch, the platform has been upgraded incrementally to standardize all marketplace commerce on **Bangladeshi Taka (BDT / `৳`)**, add **Firebase Storage profile and product media uploads**, introduce an **SSRF-hardened URL-based product metadata importer**, and expand **server-authoritative multi-gateway payment verification** across Stripe Test Mode, SSLCOMMERZ, and bKash.

---

## 2. Protecting & Exporting the Existing Project

- **Workspace Status**: The runtime workspace is not initialized as a Git repository, so no destructive Git history changes were made.
- **Preserving Live Data**: Existing Firebase project (`neural-circlet-6drm3`), Firestore database (`ai-studio-bdc1e3c0-de7d-4014-9f80-8139e260a317`), users, products, orders, startups, messages, and payment records are preserved intact. Backward-compatible helper `normalizeToPoisha()` converts legacy pre-upgrade records cleanly on read without requiring destructive database wipes.
- **Recommended Checkpoint Flow**: Export the workspace archive or run `git init && git add . && git commit -m "Baseline VentureSphere BDT upgrade"` before pushing to GitHub.

---

## 3. Bangladeshi Currency (`BDT` / `৳`) Architecture

All marketplace prices, shipping fees, taxes, discounts, order totals, payment logs, seller revenue analytics, and startup funding targets use Bangladeshi Taka:

- **Integer Storage (`poisha`)**: `1 BDT = 100 poisha`. Storing integer minor units in Firestore and calculating all totals on the server via `calculateCheckoutTotalsPoisha()` (`shared/currency.ts`) prevents floating-point rounding drift.
- **Consistent Formatting**: `formatBdtFromPoisha()` uses `Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT' })` normalized to `৳ 1,500`, `৳ 2,750`, `৳ 12,999`.
- **Backward Compatibility**: `normalizeToPoisha(amount, currency)` treats records with `currency === 'BDT'` as poisha directly and safely converts legacy non-BDT values into poisha on read.
- **Currency-Aware Minor Units**: Stripe Checkout treats `bdt` as a 2-decimal currency (minor unit = poisha), so `StripeGateway` passes `unit_amount: Math.round(unitPricePoisha)` 1:1. `SSLCommerzGateway` and `BkashGateway` convert poisha to decimal Taka strings (`(poisha / 100).toFixed(2)`) as required by Bangladeshi gateway APIs.

---

## 4. Personal Profile Management & Firebase Storage

- **Storage Helper (`src/services/storageService.ts`)**: Enforces client-side validation allowing only `image/jpeg`, `image/jpg`, `image/png`, and `image/webp` up to **5 MB** (`5 * 1024 * 1024` bytes).
- **Paths**:
  - Profile avatars: `profile-images/{userId}/{timestamp}_{filename}`
  - Product media: `product-images/{sellerId}/{timestamp}_{filename}`
- **Profile Capabilities (`src/pages/CollaborationPages.tsx`)**: All five user roles can preview, upload, replace, or remove their profile image (with cleanup via `deleteStorageFileByUrl`), edit full name, bio, location, phone, company, and role-specific metadata (`storeName`, `storeDescription`, `headline`, `focusIndustries`, `businessInterests`) synced across `users/{uid}` and `publicProfiles/{uid}` while `role` and `accountStatus` remain immutable to non-admins.
- **Visibility**: Profile avatars appear in the dashboard sidebar (`DashboardLayout.tsx`), Seller storefront info on `ProductDetailsPage.tsx`, and the Admin User Management table (`AdminDashboard.tsx`).

---

## 5. Seller Product Management & URL-Based Product Import

### Unified Add / Edit Flow (`SellerDashboard.tsx`)
Sellers can create products via **Manual Entry** or **Import Using URL** tabs feeding the exact same form:
- **Fields**: Title, Description, Category, Selling Price (`BDT ৳`), Stock Quantity, Brand, SKU, Shipping Info, Specifications (`label`/`value` pairs), Listing Status (`active`, `draft`, `out_of_stock`), up to 6 Product Images (local upload, external URL, or presets), and Source metadata (`sourceType`, `sourceUrl`).
- **Buyer Storefront Preview**: Sellers can preview the exact card/detail presentation—image gallery, BDT price, brand, SKU, shipping info, specifications, and description—both inside the editor modal and from the "My Products" inventory table before publishing.
- **Price & Publishing Safeguards**: The URL importer **never** copies an external store's price as the seller's selling price and **never** auto-publishes imported listings.

### Server Metadata Importer (`server/services/productImporter.ts` & `server/routes/products.ts`)
- Authenticated, rate-limited `POST /api/products/import-url` fetches public HTML, parses `<script type="application/ld+json">` (`Product` schema), OpenGraph (`og:title`, `og:description`, `og:image`, `product:brand`, `product:category`), and standard `<meta>`/`<title>` tags.
- If a remote site blocks automated requests, times out, or returns partial metadata, the endpoint gracefully returns `200` with `{ success: false, message: "We couldn't automatically retrieve all product details. You can continue by entering the information manually." }` so the seller can continue seamlessly.

---

## 6. SSRF & URL Security Hardening

`validateSafeExternalUrl()` inside `server/services/productImporter.ts` enforces strict defense-in-depth before making outbound requests:
1. **Protocol Allowlist**: Permits `http:` and `https:` only (blocks `file:`, `ftp:`, `javascript:`, `data:`).
2. **Hostname & Literal IP Blocking**: Rejects `localhost`, `.local`, `.internal`, IPv4 private/loopback/link-local/CGNAT/reserved ranges (`10.0.0.0/8`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`), and IPv6 loopback/unique-local/link-local (`::1`, `fc00::/7`, `fe80::/10`, IPv4-mapped `::ffff:...`).
3. **DNS Resolution Validation**: Resolves hostnames via `dns.lookup(..., { all: true })` and aborts if any resolved IP falls in a non-public range.
4. **Redirect Re-Validation**: Uses `redirect: 'manual'`, caps hops at 3 redirects, and re-runs `validateSafeExternalUrl()` on every `Location` header.
5. **Resource Bounds**: Enforces an 8-second `AbortSignal.timeout(8000)`, rejects non-HTML content types, and caps response body reads at **1.5 MB**.

---

## 7. Payment Architecture & Authoritative Verification

Implemented in `server/services/payment/` and `server/routes/payments.ts`:

- **Authoritative Price & Total Calculation**: `PaymentService.calculateAuthoritativeOrder()` ignores browser-submitted unit prices/totals, reads live product prices (`price`, `currency`) and `platformSettings/global` via `adminDb` (or Cloud Firestore REST API using the caller's Firebase Bearer `idToken` on Starter Tier), verifies stock availability, and computes integer poisha totals.
- **Supported Gateways (`PaymentGateway` interface)**:
  - **Stripe Checkout (`StripeGateway.ts`)**: Test-mode checkout sessions in `bdt`, raw-body cryptographic signature verification (`stripe-signature`), session verification, and refund support.
  - **SSLCOMMERZ (`SSLCommerzGateway.ts`)**: Official Bangladesh v4 session initiation (`gwprocess/v4/api.php`), IPN/callback verification (`POST /api/payments/sslcommerz/callback`), Validation API (`validator/api/validationserverAPI.php`), and refund initiation.
  - **bKash (`BkashGateway.ts`)**: Tokenized Checkout (`tokenized/checkout/token/grant`, `create`, `execute`, `payment/refund`) adapter.
- **Honest Unconfigured Handling**: Missing merchant credentials return `configured: false` with a clear configuration message; the app **never** simulates fake payment success.
- **Separate Status Lifecycles**:
  - `paymentStatus`: `'pending' | 'processing' | 'successful' | 'paid' | 'failed' | 'cancelled' | 'refunded'`
  - `orderStatus`: `'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled'`

### API Endpoints
| Endpoint | Method | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | Public | Health check |
| `/api/products/import-url` | `POST` | Bearer ID Token + Rate Limit | SSRF-safe product metadata extraction |
| `/api/payments/providers` | `GET` | Public | Configured status for Stripe, SSLCOMMERZ, bKash (`currency: "BDT"`) |
| `/api/payments/calculate` | `POST` | Bearer ID Token | Authoritative server-side BDT poisha breakdown |
| `/api/payments/create` & `/checkout` | `POST` | Bearer ID Token + Rate Limit | Server-validated payment session initiation |
| `/api/payments/verify-session` | `POST` | Bearer ID Token | Gateway verification on return redirect |
| `/api/payments/status/:orderId` | `GET` | Bearer ID Token | Fetch payment/order verification state |
| `/api/payments/sslcommerz/callback` | `POST` | Gateway IPN (`val_id`) | SSLCOMMERZ validation callback |
| `/api/payments/refund` | `POST` | Bearer ID Token | Refund initiation |
| `/api/payments/webhook` | `POST` | Stripe Signature (Raw Body) | Idempotent webhook reconciliation (`webhookEvents`) |

---

## 8. Database Schema & Security Rules

- **Schema (`firebase-blueprint.json`)**: Updated for `users` & `publicProfiles` (`profileImage`, `storeName`, `storeDescription`, `businessInterests`), `products` (`currency: "BDT"`, `brand`, `sku`, `shippingInfo`, `specifications`, `sourceUrl`, `sourceType`, `publishedAt`), `orders` (`discount`, `tax`, `transactionId`, `verifiedAt`), `payments` (`transactionId`, `verifiedAt`), and `platformSettings` (`taxPercent`, `bkashEnabled`).
- **Firestore Rules (`firestore.rules`)**: Validated via `npm run lint:rules` and deployed live. Enforces owner/admin boundaries, verified-email gates, role/status immutability for non-admins, BDT non-negative checks, and server-only `payments`/`webhookEvents` protection.
- **Storage Rules (`storage.rules`)**: Allows public read of uploaded profile/product images while restricting writes to verified authenticated owners matching `request.auth.uid == userId` / `sellerId` with `image/(jpeg|jpg|png|webp)` MIME check and `<= 5 MB` size cap.

---

## 9. Environment Variables & Setup Steps

1. Run `npm install`.
2. Ensure **Email/Password** and **Google** providers are active in Firebase Authentication.
3. Activate **Firebase Storage** in the Firebase Console (`neural-circlet-6drm3.firebasestorage.app`) and publish `storage.rules`.
4. Add desired secrets to your environment (`.env.example` documents `APP_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SSLCOMMERZ_*`, `BKASH_*`).
5. Start the app with `npm run dev` (or `npm run build && npm run start`).

---

## 10. Known Limitations & Unverified Credentialed Paths

1. **Starter Tier Admin SDK IAM**: Without `roles/datastore.user` IAM permissions on a user-owned upgraded GCP project, server-side `adminDb` writes inside `/api/payments/webhook` or `/api/payments/verify-session` report `PERMISSION_DENIED` cleanly (`firestoreUpdated: false`) rather than crashing, while server-side authoritative reads fall back safely to Firestore REST API with the authenticated user's Bearer token.
2. **Sandbox Gateway Credentials**: Live hosted redirects and webhook/IPN settlement for Stripe, SSLCOMMERZ, and bKash require real sandbox/test credentials in server secrets; without them, `/api/payments/providers` reports `configured: false` and orders remain `pending`.
3. **Firebase Storage Provisioning**: Local file upload requires Firebase Storage to be enabled in the Firebase Console and `storage.rules` published.
4. **JavaScript-Heavy External Stores**: Sites that block non-browser requests or render product details purely via client-side JavaScript return a friendly fallback message allowing manual entry.
