# VentureSphere — Production Release Checklist

Complete every unchecked item below before changing the release decision to `READY FOR PUBLIC RELEASE`.

## 1. Environment & Secrets (Blocker)
- [ ] Replace placeholder `STRIPE_SECRET_KEY` with a valid Stripe key (`sk_test_...` for staging, `sk_live_...` for production).
- [ ] Configure `VITE_STRIPE_PUBLISHABLE_KEY` (`pk_test_...` / `pk_live_...`) matching the secret key mode.
- [ ] Configure `STRIPE_WEBHOOK_SECRET` (`whsec_...`) and point Stripe webhook endpoint to `https://<your-domain>/api/payments/webhook`.
- [ ] Set `NODE_ENV=production` and confirm `ALLOW_SANDBOX_PAYMENTS` is **unset** or `false`.
- [ ] Set `APP_URL` to the exact public HTTPS origin (no trailing slash).
- [ ] Set `PROMO_PAYMENT_SIGNING_SECRET` to a persistent 32+ byte random secret.
- [ ] (Optional, for Bangladesh gateways) Configure real merchant credentials for `SSLCOMMERZ_*` and `BKASH_*` and verify callbacks end-to-end.

## 2. Cloud IAM & Database (Blocker)
- [ ] Deploy the backend on a user-owned Google Cloud / hosting environment with service-account IAM access to Firestore (`roles/datastore.user`).
- [ ] Verify that `POST /api/payments/webhook` updates `orders`, writes `payments`, records `webhookEvents` idempotently, and decrements product `stock` atomically without `PERMISSION_DENIED`.
- [ ] Move promotion payment verification receipts from in-memory `Map` storage (`server/routes/promotions.ts`) to durable Firestore persistence once Admin SDK IAM is active.
- [ ] Configure automated Firestore backups / Point-in-Time Recovery (PITR) and export alert policies.
- [ ] Review and harden `firestore.rules` (especially `orders/{orderId}/{subcollection}` field schemas).

## 3. End-to-End QA (Required Before Launch)
- [ ] Complete real Stripe Test Mode purchase (BDT or USD fallback) and verify redirect, webhook update, stock decrement, and order receipt.
- [ ] Trigger a duplicate Stripe webhook replay and verify it is ignored idempotently (`duplicate`).
- [ ] Test Admin refund flow (`POST /api/payments/refund`) and confirm non-Admin roles receive `403`.
- [ ] Test seller product image upload persistence across logout, refresh, and server restart.
- [ ] Test Admin Featured Product create, reorder, schedule expiration, deactivate, delete, and confirm seller access is denied.
- [ ] Test SSLCOMMERZ and bKash end-to-end if enabling those methods publicly.

## 4. Security, Maintenance & Operations
- [ ] Resolve or formally accept transitive dependency advisories reported by `bun audit` (`@grpc/grpc-js`, `websocket-driver`, `minimatch`).
- [ ] Replace placeholder `/SECURITY.md` with real supported versions and a monitored security contact email.
- [ ] Configure HTTPS domain, monitoring/uptime alerts on `/api/health`, and error logging.
- [ ] Update `public/sitemap.xml` and `public/robots.txt` URLs to use your final canonical `https://` domain.

## 5. Already Verified in This Audit
- [x] `compile_applet` production Vite build succeeds.
- [x] `lint_applet` (`tsc --noEmit`) passes cleanly.
- [x] `npm run lint:rules` (`eslint firestore.rules`) passes cleanly.
- [x] Native Node `v22.24.0` TypeScript stripping verified compatible with `server.ts` / `server/` / `shared/`.
- [x] Baseline HTTP security headers applied (iframe-compatible; no `X-Frame-Options`).
- [x] Dedicated rate limiter active on `/api/products/upload-image`.
- [x] Production `/api/health` hides `stripeDebug` metadata.
- [x] Sandbox fallback payments blocked when `NODE_ENV=production`.
- [x] Refund endpoint restricted to verified Admin users.
- [x] SEO meta tags, OpenGraph/Twitter cards, favicon, JSON-LD, `robots.txt`, `sitemap.xml`, and dashboard `noindex` in place.
- [x] Existing 4 active Firestore products preserved intact.
