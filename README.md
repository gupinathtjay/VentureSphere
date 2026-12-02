# VentureSphere

**Connecting Ideas, Empowering Entrepreneurs, Building the Future.**

VentureSphere is a full-stack digital business ecosystem connecting **Customers**, **Sellers**, **Entrepreneurs**, **Investors**, and **Administrators** inside a single role-based web platform built with React, TypeScript, Tailwind CSS, Express.js, Firebase Authentication, Cloud Firestore, Firebase Storage, and multi-gateway Bangladeshi Taka (BDT) payment orchestration.

---

## Core Upgrades & Features

- **Five Role-Based Workspaces**: Dedicated dashboards and guards for Customers, Sellers, Entrepreneurs, Investors, and Administrators backed by Cloud Firestore Security Rules.
- **Bangladeshi Currency Standard (`BDT` / `৳`)**: Monetary amounts are stored in integer **poisha** (`1 BDT = 100 poisha`) using `shared/currency.ts`, formatted cleanly as `৳ 1,500` / `৳ 12,999` via `Intl.NumberFormat('en-BD')`, and computed on the backend with integer arithmetic while maintaining backward compatibility for pre-existing records.
- **Personal Profile Management & Firebase Storage**: All roles can preview, upload, replace, and delete profile pictures (`profile-images/{userId}/{fileName}`, JPG/JPEG/PNG/WebP up to 5 MB) and update role-specific details without altering `role` or `accountStatus`.
- **Seller Catalog & URL-Based Product Importer**: Sellers can list products via **Manual Entry** or **Import Using URL** (`POST /api/products/import-url` with SSRF protection, JSON-LD & OpenGraph parsing, friendly manual fallback), upload local product images (`product-images/{sellerId}/{fileName}`), edit specifications, and inspect a live **Buyer Storefront Preview** before publishing. Imported listings never copy external prices automatically or auto-publish.
- **Multi-Gateway Payment Verification (`BDT`)**: Unified `PaymentService` supporting **Stripe Checkout (Test Mode)**, **SSLCOMMERZ**, and **bKash Tokenized Checkout** with server-authoritative order calculation (`/api/payments/calculate`), signature/API verification, and separate `paymentStatus` vs `orderStatus` tracking.
- **Startup Hub & Private Data Room**: Entrepreneurs showcase ventures with BDT funding targets and unlock confidential pitch documents upon accepting investor inquiries.
- **Real-Time Messaging & Admin Governance**: 1-to-1 Firestore messaging, role notifications, user/product/startup/order moderation, payment ledger view, and BDT shipping/tax/provider configuration.

---

## Protecting Your Existing Project (Export / GitHub Backup)

This workspace is not initialized as a Git repository. Before applying major updates or deploying elsewhere, back up your project and Firebase state safely:

1. Download/export the project archive from your workspace or initialize a repository locally:
   ```bash
   git init
   git add .
   git commit -m "Checkpoint: VentureSphere before deployment"
   ```
2. Connect a remote GitHub repository (`git remote add origin <your-repo-url> && git push -u origin main`).
3. **Never** delete or recreate your Firebase project (`neural-circlet-6drm3`) or database (`ai-studio-bdc1e3c0-de7d-4014-9f80-8139e260a317`) — existing users, products, orders, startups, and messages remain intact.

---

## Setup & Configuration

### 1. Install Dependencies

```bash
npm install
```

### 2. Firebase Console Configuration

Firebase config is defined in `firebase-applet-config.json`.

- **Authentication**: In Firebase Console -> **Authentication -> Sign-in method**, enable **Email/Password** alongside Google Sign-In.
- **Firebase Storage**: In Firebase Console -> **Storage**, initialize the default bucket (`neural-circlet-6drm3.firebasestorage.app`) and publish the rules in `storage.rules`.
- **Firestore Security Rules**: `firestore.rules` is validated and deployed; re-validate anytime with `npm run lint:rules`.
- **Bootstrapped Admin**: Signing in with verified `gupinath.eh@gmail.com` initializes the Administrator account.

### 3. Environment Variables

Configure secrets in your deployment environment (see `.env.example` — never commit real keys):

| Variable | Description |
| :--- | :--- |
| `APP_URL` | Public URL of the running application (gateway callbacks/redirects) |
| `STRIPE_SECRET_KEY` | Stripe test-mode secret key (`sk_test_...`) |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Stripe test-mode publishable key (`pk_test_...`) |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (`whsec_...`) for `/api/payments/webhook` |
| `BDT_TO_USD_RATE` | Optional USD per 1 BDT conversion multiplier (default `"0.0083"`) when Stripe account falls back from BDT to USD |
| `SSLCOMMERZ_STORE_ID` | SSLCOMMERZ store ID (Bangladesh gateway) |
| `SSLCOMMERZ_STORE_PASSWORD` | SSLCOMMERZ store password |
| `SSLCOMMERZ_SANDBOX` | `"true"` for sandbox or `"false"` for live |
| `BKASH_APP_KEY` | bKash Tokenized Checkout app key |
| `BKASH_APP_SECRET` | bKash Tokenized Checkout app secret |
| `BKASH_USERNAME` | bKash merchant username |
| `BKASH_PASSWORD` | bKash merchant password |
| `BKASH_SANDBOX` | `"true"` for sandbox or `"false"` for live |

### 4. Development & Verification Commands

```bash
npm run dev          # Start Express + Vite dev server on port 3000
npm run lint         # TypeScript check (tsc --noEmit)
npm run lint:rules   # ESLint verification for firestore.rules
npm run build        # Build production frontend bundle to dist/
npm run start        # Start production Node server (server.ts)
```

---

## Additional Documentation

See `PROJECT_DOCUMENTATION.md` for full architectural specifications, SSRF protections, BDT poisha storage design, database collections, API endpoints, and verified vs. manual setup steps.
