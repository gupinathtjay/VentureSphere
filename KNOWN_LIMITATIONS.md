# VentureSphere — Known Limitations

1. **Preview Runtime Placeholder Secret (`STRIPE_SECRET_KEY`):**  
   Live `/api/health` in the AI Studio preview environment reports a 6-character placeholder value for `STRIPE_SECRET_KEY` (`stripeConfigured: false`). Real Stripe Checkout sessions cannot be created until a valid key (`sk_test_...` or `sk_live_...`) reaches the running runtime.

2. **Starter Tier Server-Side Firestore IAM Limitation:**  
   Backend Firebase Admin SDK writes fail with `PERMISSION_DENIED` on Starter Tier AI Studio projects that do not grant service-account IAM write permissions. Consequently:
   - Stripe webhooks (`POST /api/payments/webhook`) cannot update `orders`, `payments`, `webhookEvents`, or decrement `products.stock` automatically on this runtime.
   - Server-side promotion payment verification falls back to authenticated client-SDK submission for Admin review.

3. **Unconfigured Bangladesh Payment Gateways:**  
   `SSLCOMMERZ` and `bKash` adapters exist in `server/services/payment/`, but merchant credentials are not configured in this environment. Neither gateway has been live-tested end-to-end.

4. **In-Memory Promotion Payment Receipts:**  
   `server/routes/promotions.ts` keeps test checkout sessions and verified receipt caches in process memory (`Map`, capped at 1,000 entries). A server restart clears those caches; Admins must manually inspect transaction references when `check-receipt` returns `source: "none"`.

5. **Firestore-Chunked Media Storage:**  
   Uploaded images (`<= 5 MB`, JPG/PNG/WebP) are stored persistently in Firestore (`mediaAssets` + `chunks`) and served with LRU caching through `/api/media/:mediaId` because Firebase Storage buckets are not available in this Starter Tier project. This is permanent and reliable across refreshes/restarts, though higher traffic deployments should eventually move binary objects to Firebase Storage or Cloud Storage CDN for lower Firestore read costs. Legacy `/api/uploads/:filename` links point to ephemeral temp storage and should be re-uploaded.

6. **Transitive Dependency Advisories:**  
   `bun audit` reports 3 high and 2 low advisories across `@grpc/grpc-js`, `websocket-driver` (unused Realtime Database compat dependency), and `minimatch` (lint tooling). Upgrading them requires coordinated testing with `firebase` and `firebase-admin`.

7. **Placeholder `SECURITY.md`:**  
   The root `SECURITY.md` file contains an unfilled GitHub template and should be replaced with real contact details and disclosure policies before public launch.

8. **Rate Limiting Scope:**  
   `express-rate-limit` uses default in-memory stores per server process. Multi-instance horizontal scaling will require a shared store (e.g., Redis) for globally consistent rate limits.

9. **Untested Live E2E Flows:**  
   Because live payment keys, merchant sandboxes, and interactive browser sessions are not active inside this audit environment, live payment redirects, webhook retries, and authenticated multi-role browser clicks were not executed end-to-end.
