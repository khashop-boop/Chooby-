# Security Specification — Chooby la prospera

## Data Invariants
1. Only the authenticated, email-verified business owner (`sarkinfasaha@gmail.com` or an entry in `/admins/{uid}`) may read or write any business record.
2. Every document in `customers`, `walletTransactions`, `orders`, `trackingEvents`, `expenses`, `settings`, and `auditLogs` must store `ownerId == request.auth.uid`, immutable after creation.
3. Every `walletTransaction` and `order` must reference an existing `customerId` owned by the authenticated owner (verified via `get()` on create).
4. Order totals must be mathematically consistent on the wire: `totalPurchaseCost == quantity * unitPurchaseCost`, `totalCustomerCharge == quantity * unitSellingPrice`, `profitPerProduct == unitSellingPrice - unitPurchaseCost`, `totalProfit == totalCustomerCharge - totalPurchaseCost` (checked within 0.02 floating-point tolerance).
5. `auditLogs` and `trackingEvents` are strictly append-only (`allow update, delete: if false`).
6. All timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
7. All document IDs must match `^[a-zA-Z0-9_\-]+$` with length <= 128.
8. All URL fields (`logoUrl`, `profileImageUrl`, `productImageUrl`, `trackingUrl`) strictly disallow `javascript:` and untrusted schemes.
9. Zero shadow/ghost fields allowed on create (`hasAll` + `hasOnly`) or update (`affectedKeys().hasOnly(...)`).
10. Wallet `deposit` and `refund` amounts must be strictly positive (`> 0`); `adjustment` must be non-zero (`!= 0`). Expense `amount` must be `> 0`.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/customers` -> PERMISSION_DENIED
2. Non-owner verified user (`attacker@example.com`) list of `/orders` -> PERMISSION_DENIED
3. Owner email spoof with `email_verified: false` -> PERMISSION_DENIED
4. Creating a customer with extra shadow field `{ ..., isAdmin: true }` -> PERMISSION_DENIED
5. Creating an order with `ownerId: "other-uid"` -> PERMISSION_DENIED
6. Creating an order for a non-existent `customerId` -> PERMISSION_DENIED
7. Creating an order with spoofed `totalProfit` that disagrees with `totalCustomerCharge - totalPurchaseCost` -> PERMISSION_DENIED
8. Creating an order with `quantity: -5` or `unitSellingPrice: -10` -> PERMISSION_DENIED
9. Creating a wallet deposit with `amount: -100` -> PERMISSION_DENIED
10. Modifying or deleting an `/auditLogs/{id}` record -> PERMISSION_DENIED
11. Injecting a 2KB invalid document ID containing spaces/slashes -> PERMISSION_DENIED
12. Setting `createdAt` to a client-forged past timestamp on create -> PERMISSION_DENIED
