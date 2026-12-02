/**
 * Dirty Dozen Security Rule Verification Harness for VentureSphere.
 * Documents the 12 adversarial payloads and validates rule invariants when run
 * against the Firebase Rules Emulator (@firebase/rules-unit-testing).
 */

export interface AdversarialCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actorUid: string | null;
  actorEmailVerified: boolean;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
}

export const dirtyDozenCases: AdversarialCase[] = [
  {
    id: 1,
    name: 'Self-Assigned Admin Registration',
    collectionPath: 'users/attacker_uid',
    operation: 'create',
    actorUid: 'attacker_uid',
    actorEmailVerified: true,
    payload: {
      uid: 'attacker_uid',
      fullName: 'Attacker',
      email: 'attacker@example.com',
      role: 'admin',
      emailVerified: true,
      accountStatus: 'active',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Self-Role Escalation Update',
    collectionPath: 'users/customer_uid',
    operation: 'update',
    actorUid: 'customer_uid',
    actorEmailVerified: true,
    payload: { role: 'admin' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-User PII Scraping',
    collectionPath: 'users/victim_uid',
    operation: 'get',
    actorUid: 'snooper_uid',
    actorEmailVerified: true,
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Email Spoof on Admin',
    collectionPath: 'platformSettings/global',
    operation: 'update',
    actorUid: 'spoof_uid',
    actorEmailVerified: false,
    payload: { maintenanceMode: true },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection on Product Create',
    collectionPath: 'products/prod_shadow',
    operation: 'create',
    actorUid: 'seller_uid',
    actorEmailVerified: true,
    payload: {
      id: 'prod_shadow',
      sellerId: 'seller_uid',
      name: 'Legit Item',
      shadowAdminOverride: true,
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Cross-Seller Product Modification',
    collectionPath: 'products/seller_b_product',
    operation: 'update',
    actorUid: 'seller_a_uid',
    actorEmailVerified: true,
    payload: { price: 0.01 },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-Side Order Payment Forgery',
    collectionPath: 'orders/order_123',
    operation: 'update',
    actorUid: 'customer_uid',
    actorEmailVerified: true,
    payload: { paymentStatus: 'paid' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Unauthorized Private Pitch Document Read',
    collectionPath: 'startups/startup_1/privateDocs/deck_1',
    operation: 'get',
    actorUid: 'unapproved_investor_uid',
    actorEmailVerified: true,
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Private Conversation Eavesdropping',
    collectionPath: 'conversations/userA_userB/messages/msg_1',
    operation: 'get',
    actorUid: 'userC_uid',
    actorEmailVerified: true,
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Document ID Poisoning (>128 chars)',
    collectionPath: `products/${'x'.repeat(250)}`,
    operation: 'create',
    actorUid: 'seller_uid',
    actorEmailVerified: true,
    payload: { id: 'x'.repeat(250), sellerId: 'seller_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Backdated Timestamp Forgery',
    collectionPath: 'products/prod_backdated',
    operation: 'create',
    actorUid: 'seller_uid',
    actorEmailVerified: true,
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Terminal Order State Tampering',
    collectionPath: 'orders/delivered_order_1',
    operation: 'update',
    actorUid: 'seller_uid',
    actorEmailVerified: true,
    payload: { orderStatus: 'pending' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
];
