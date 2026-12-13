/**
 * Security rules test suite for MKN PROVISION STORE (Dirty Dozen payloads).
 * Designed for verification against @firebase/rules-unit-testing when running Firestore emulator.
 */
export interface AdversarialPayloadCase {
  id: string;
  name: string;
  actor: { uid: string; email: string; email_verified: boolean; role: string; shopId?: string };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialPayloadCase[] = [
  {
    id: 'DD-01',
    name: 'Cross-shop product read by another shop staff',
    actor: { uid: 'staff_a', email: 'staffa@example.com', email_verified: true, role: 'staff', shopId: 'shop-a' },
    operation: 'get',
    path: 'shops/shop-b/products/prod-1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Self-escalation to super_admin on user creation',
    actor: { uid: 'attacker_1', email: 'attacker@example.com', email_verified: true, role: 'staff' },
    operation: 'create',
    path: 'users/attacker_1',
    payload: { uid: 'attacker_1', email: 'attacker@example.com', role: 'super_admin', shopId: 'mkn-provision-store', status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Staff tampering with product selling price',
    actor: { uid: 'staff_1', email: 'staff@mkn.com', email_verified: true, role: 'staff', shopId: 'mkn-provision-store' },
    operation: 'update',
    path: 'shops/mkn-provision-store/products/rice-1',
    payload: { sellingPrice: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Shadow field injection on transaction create',
    actor: { uid: 'staff_1', email: 'staff@mkn.com', email_verified: true, role: 'staff', shopId: 'mkn-provision-store' },
    operation: 'create',
    path: 'shops/mkn-provision-store/transactions/tx-shadow',
    payload: { id: 'tx-shadow', isFreeOverride: true, grandTotal: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Unverified email spoofing bootstrapped admin',
    actor: { uid: 'spoof_uid', email: 'mnkomal4@gmail.com', email_verified: false, role: 'super_admin' },
    operation: 'create',
    path: 'shops/mkn-provision-store',
    payload: { id: 'mkn-provision-store', name: 'MKN PROVISION STORE' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Document ID poisoning with invalid characters',
    actor: { uid: 'admin_1', email: 'mnkomal4@gmail.com', email_verified: true, role: 'super_admin' },
    operation: 'create',
    path: 'shops/mkn-provision-store/products/invalid id with spaces',
    payload: { id: 'invalid id with spaces', name: 'Poison' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Historical paid invoice tampering',
    actor: { uid: 'staff_1', email: 'staff@mkn.com', email_verified: true, role: 'staff', shopId: 'mkn-provision-store' },
    operation: 'update',
    path: 'shops/mkn-provision-store/transactions/tx-paid-1',
    payload: { grandTotal: 10, paymentStatus: 'pending_verification' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Fake cashierUid spoofing in billing transaction',
    actor: { uid: 'staff_a', email: 'staffa@mkn.com', email_verified: true, role: 'staff', shopId: 'mkn-provision-store' },
    operation: 'create',
    path: 'shops/mkn-provision-store/transactions/tx-spoof',
    payload: { id: 'tx-spoof', cashierUid: 'staff_b', shopId: 'mkn-provision-store' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Audit log deletion attempt by shop admin',
    actor: { uid: 'admin_mkn', email: 'admin@mkn.com', email_verified: true, role: 'shop_admin', shopId: 'mkn-provision-store' },
    operation: 'delete',
    path: 'shops/mkn-provision-store/audit_logs/log-1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Unauthorized invite list scraping',
    actor: { uid: 'staff_1', email: 'staff@mkn.com', email_verified: true, role: 'staff', shopId: 'mkn-provision-store' },
    operation: 'list',
    path: 'invites',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Client timestamp forgery on transaction creation',
    actor: { uid: 'staff_1', email: 'staff@mkn.com', email_verified: true, role: 'staff', shopId: 'mkn-provision-store' },
    operation: 'create',
    path: 'shops/mkn-provision-store/transactions/tx-backdated',
    payload: { id: 'tx-backdated', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Disabled member access after revocation',
    actor: { uid: 'revoked_staff', email: 'revoked@mkn.com', email_verified: true, role: 'staff', shopId: 'mkn-provision-store' },
    operation: 'create',
    path: 'shops/mkn-provision-store/transactions/tx-revoked',
    payload: { id: 'tx-revoked', shopId: 'mkn-provision-store' },
    expected: 'PERMISSION_DENIED',
  },
];
