# VentureSphere — Security Audit Report

**Audit Date:** 2026-12-26  
**Scope:** Express API (`server.ts`, `server/**`), Firestore Security Rules (`firestore.rules`), Shared Business Logic (`shared/**`), React Client (`src/**`), Dependencies (`bun audit`)

---

## Summary of Findings & Remediation

| Severity | Finding | Location | Status |
| :--- | :--- | :--- | :--- |
| **Critical** | Any authenticated user could invoke `POST /api/payments/refund` and bypass customer ownership check (`customerId: ''`). | `server/routes/payments.ts`, `PaymentService.ts` | **Fixed** — Restricted to `requireAdmin` + explicit `allowAdminRefund` guard. |
| **Critical** | Payment completion did not verify authoritative BDT currency, paid amount `>=` order total, or atomic stock availability. | `server/services/payment/PaymentService.ts` | **Fixed** — Enforced BDT currency check, amount check, and atomic stock rejection inside transaction. |
| **Critical** | Sandbox/test payment fallbacks (`cs_sandbox_`, HMAC `test_sandbox`) could run even when `NODE_ENV=production`. | `StripeGateway.ts`, `server/routes/promotions.ts` | **Fixed** — Blocked in production unless `ALLOW_SANDBOX_PAYMENTS=true`. |
| **High** | `verifyPayment` skipped order ownership check when a payment gateway omitted `customerId` (e.g., bKash). SSLCOMMERZ callback allowed `tranId` fallback on missing `orderId`. | `PaymentService.ts`, `server/routes/payments.ts` | **Fixed** — Added order ownership lookup when `customerId` is missing and enforced `verified.orderId === tranId`. |
| **High** | Express server lacked baseline security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS) and a global error handler. | `server.ts` | **Fixed** — Added safe headers (without `X-Frame-Options` for iframe preview) and JSON error handler. |
| **High** | `GET /api/health` exposed `stripeDebug` metadata (length/prefix) publicly in production. | `server/routes/health.ts` | **Fixed** — Omitted `stripeDebug` when `NODE_ENV === 'production'`. |
| **High** | Raw Firestore REST errors could be returned in `500` responses on upload/media endpoints; uploads lacked a tighter rate limiter. | `server/routes/uploads.ts`, `server/middleware/rateLimit.ts` | **Fixed** — Added `uploadLimiter` (20/10 min) and sanitized production `500` messages. |
| **Medium** | Seller product preview modal rendered `sourceUrl` without `sanitizeExternalUrl`; Entrepreneur doc link rendered an empty anchor if URL was unsafe. | `SellerDashboard.tsx`, `EntrepreneurDashboard.tsx` | **Fixed** — Both now require a validated `http:`/`https:` URL. |
| **Medium** | Raw Firebase Auth errors exposed account status/codes on login and password reset forms. | `src/pages/AuthPages.tsx` | **Fixed** — Added non-enumerating user-friendly error mapping. |
| **Medium** | `CartContext.updateQuantity` allowed arbitrary positive client quantities. | `src/context/CartContext.tsx` | **Fixed** — Clamped to `[0, 100]`, matching backend Zod validation. |
| **Medium** | Transitive dependency vulnerabilities (3 high, 2 low) reported by `bun audit`. | `bun.lock` (`@grpc/grpc-js`, `websocket-driver`, `minimatch`) | **Open** — Requires coordinated upgrade testing before launch. |
| **Low** | Root `SECURITY.md` contains an unfilled GitHub template. | `/SECURITY.md` | **Open** — Replace with real reporting contact before public launch. |
| **Low** | `featuredProducts` view/click counters allow unauthenticated `+1` increments without rate limiting. | `firestore.rules` | **Residual Risk** — Metrics only; does not affect pricing, ownership, or visibility. |
| **Low** | `productImporter.ts` resolves DNS before `fetch()` (standard DNS-rebinding TOCTOU window). | `server/services/productImporter.ts` | **Residual Risk** — Mitigated by private IP blocks, 3-hop redirect re-validation, `text/html` check, 1.5 MB cap, and 8s timeout. |
| **Low** | `orders/{orderId}/{subcollection}/{subDocId}` permits flexible maps up to 30 keys for owners on allowed subcollections. | `firestore.rules` | **Recommendation** — Tighten field allowlists per subcollection before scaling. |

---

## Dependency Audit (`bun audit`)

Observed output on `bun.lock` (`bun v1.4.5`):
- **High (1):** `@grpc/grpc-js` (`1.9.16`, `1.14.7`, via `firebase` and `firebase-admin`) — `getAuthContext` certificate authorization advisory (`<1.13.6`).
- **Low (1):** `@grpc/grpc-js` — error message exposure in status messages (`<1.13.6`).
- **High (2):** `websocket-driver` (`0.8.2`, via `firebase` / `firebase-admin` Realtime Database compat) — DoS crash / memory exhaustion advisories (`<0.8.3`). Note: VentureSphere uses Firestore, not Realtime Database, so this surface is unused at runtime.
- **Low (1):** `minimatch` (`11.0.9`, via `eslint` / `@firebase/eslint-plugin-security-rules`) — dev/lint tooling only.

---

## Secrets & Sensitive Data Review

- Searched `src/`, `server/`, `shared/`, and `index.html`:
  - Zero occurrences of legacy placeholder `273645`.
  - Zero hardcoded `sk_live_`, `sk_test_`, `pk_live_`, or `pk_test_` keys.
  - Zero `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, or `new Function`.
  - All external links opening in new tabs use `rel="noopener noreferrer"`.
  - `.env*` files are excluded by `.gitignore` (except `.env.example`).
- Firebase client web config (`firebase-applet-config.json`) contains public browser-scoped Firebase identifiers only (normal for Firebase Web SDK apps, protected by Firestore security rules).

---

## Firestore Rules Review

- `npm run lint:rules` (`eslint firestore.rules`) passes with **0 errors / 0 warnings**.
- Default deny (`match /{document=**} { allow read, write: if false; }`) is in place.
- `featuredProducts` create/delete and campaign edits are strictly `isAdmin()`.
- `promotionRequests` prevents sellers from marking payment verified or approving requests, and blocks Admins from setting `approvalStatus == 'approved'` unless `paymentStatus == 'verified'`.
- `users` prevents self-escalation to `admin` or changing `accountStatus`.
- **Recommendation:** Periodically review `firestore.rules` as collections evolve, especially tightening `orders` subcollection schemas and evaluating whether `mediaAssets` writes should require verified email.
