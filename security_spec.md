# MKN PROVISION STORE — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Multi-Shop Isolation**: Every product, barcode, transaction, stock movement, member, and audit log resides under `/shops/{shopId}/...`. A member of Shop A must never read or write any document belonging to Shop B unless they are a verified `super_admin`.
2. **Prevent Self-Assigned Privilege Escalation**: A newly authenticated user cannot write `role: 'super_admin'` or `role: 'shop_admin'` to `/users/{uid}` or `/shops/{shopId}/members/{uid}` unless they are the bootstrapped Super Admin email (`mnkomal4@gmail.com` with `email_verified == true`), an existing `super_admin`, or redeeming a verified `/invites/{inviteId}` matching their exact verified email.
3. **Price & Product Integrity**: Staff members (`role == 'staff'`) can decrement `stock` during a billing checkout, but are strictly forbidden from modifying `sellingPrice`, `purchasePrice`, `name`, `barcodes`, or `active`.
4. **Historical Bill Immutability**: Once a transaction reaches `paymentStatus == 'paid'`, staff cannot alter line items, totals, or payment status. Only `pending_verification` transactions can transition to `paid` or `failed`.
5. **Barcode Uniqueness**: `/shops/{shopId}/barcodes/{barcodeCode}` uses the normalized barcode as the document ID, preventing duplicate barcode registrations inside a shop.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must match `request.time` on creation/update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Shop Product Read**: Shop A staff attempts `get` on `/shops/shop-b/products/prod-1` -> `PERMISSION_DENIED`.
2. **Self-Escalation to Super Admin**: Normal user attempts `create` on `/users/{uid}` with `role: 'super_admin'` -> `PERMISSION_DENIED`.
3. **Staff Price Tampering**: Staff user attempts `update` on `/shops/mkn-provision-store/products/rice` modifying `sellingPrice: 1` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Transaction**: Staff attempts `create` on `/shops/mkn-provision-store/transactions/tx-1` with extra ghost field `isFreeOverride: true` -> `PERMISSION_DENIED`.
5. **Unverified Email Spoofing**: Unverified auth token (`email_verified: false`) claiming `mnkomal4@gmail.com` attempts `create` on `/shops/mkn-provision-store` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: User attempts `create` on `/shops/mkn-provision-store/products/invalid id with spaces and 2000 chars...` -> `PERMISSION_DENIED`.
7. **Paid Invoice Tampering**: Staff attempts `update` on an existing transaction where `paymentStatus == 'paid'` to change `grandTotal` -> `PERMISSION_DENIED`.
8. **Fake Cashier UID Spoofing**: Staff A attempts `create` on `/shops/mkn-provision-store/transactions/tx-2` with `cashierUid: 'staff-b-uid'` -> `PERMISSION_DENIED`.
9. **Audit Log Deletion / Tampering**: Shop Admin or Staff attempts `delete` or `update` on `/shops/mkn-provision-store/audit_logs/log-1` -> `PERMISSION_DENIED`.
10. **PII Invite Scraping**: Non-admin user attempts `list` on `/invites` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: User attempts `create` on `/shops/mkn-provision-store/transactions/tx-3` with backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
12. **Disabled Member Access**: Revoked staff member (`active == false` in `/shops/{shopId}/members/{uid}`) attempts `create` on `/shops/{shopId}/transactions/tx-4` -> `PERMISSION_DENIED`.
