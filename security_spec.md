# VentureSphere Security Specification & Payload-First TDD

## 1. Core Data Invariants
1. **Role & Privilege Isolation**: No user may create a `users/{uid}` or `publicProfiles/{uid}` record with `role == 'admin'`, nor update their own `role` or `accountStatus`. Only a verified administrator (`gupinath.eh@gmail.com` or an existing record in `admins/{uid}` with `email_verified == true`) can manage `admins` or elevate roles.
2. **PII Isolation**: Private user records (`users/{uid}`) containing `email` and `phone` are readable only by the owning user (`uid == request.auth.uid`) or a verified admin. Public marketplace/startup discovery reads exclusively from non-PII `publicProfiles/{uid}`.
3. **Catalog & Startup Ownership**: Sellers may create/modify/delete only `products` where `sellerId == request.auth.uid`. Entrepreneurs may create/modify/delete only `startups` where `founderId == request.auth.uid`.
4. **Confidential Pitch Document Gate**: `startups/{startupId}/privateDocs/{docId}` is accessible only to the startup's `founderId`, verified admins, or investors explicitly listed in `startups/{startupId}/docAccess/{investorId}`.
5. **Payment & Order Integrity**: Customers may only create `orders` with `paymentStatus == 'pending'` and `orderStatus == 'pending'`. Clients cannot directly mark an order or payment record as `paid`.
6. **Conversation & Notification Privacy**: Only the two participants in `conversations/{conversationId}.participantIds` may read or write messages inside `conversations/{conversationId}/messages/{messageId}`. Notifications are readable only by `resource.data.userId == request.auth.uid`.
7. **Temporal & ID Integrity**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), every string enforces `.size()` limits, and `createdAt`/`updatedAt` match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Self-Assigned Admin Registration**: Creating `/users/attacker1` with `{ role: "admin", uid: "attacker1", ... }`.
2. **Privilege Escalation Update**: Updating own `/users/user1` with `{ role: "admin" }` or `{ accountStatus: "active" }` after suspension.
3. **PII Scraping**: Authenticated user `user2` calling `get` or `list` on `/users/user1` to read email/phone.
4. **Unverified Email Spoof**: Caller with `email: "gupinath.eh@gmail.com"` and `email_verified: false` attempting admin write.
5. **Shadow Field Injection**: Creating `/products/prod1` with an extra undocumented field `{ isFeaturedOverride: true }`.
6. **Cross-Seller Product Hijack**: Seller A updating `/products/prodOwnedBySellerB`.
7. **Client-Side Payment Forgery**: Customer updating `/orders/ord1` to `{ paymentStatus: "paid" }` or writing `/payments/pay1` directly.
8. **Confidential Pitch Leak**: Unapproved investor reading `/startups/s1/privateDocs/doc1`.
9. **Eavesdropping Conversation List**: User C querying `/conversations` or reading `/conversations/userA_userB/messages/msg1`.
10. **ID Poisoning / DoW**: Creating `/products/` with a 2,000-character document ID or 50KB `name` string.
11. **Timestamp Forgery**: Creating `/orders/ord2` with backdated `createdAt` instead of `request.time`.
12. **Status Terminal Bypass**: Customer modifying an already `delivered` or `cancelled` order.
