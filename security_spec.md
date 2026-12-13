# KwartaKo Security Specification (Phase 0)

## 1. Data Invariants
1. **User Isolation**: Every financial document (`preferences`, `transactions`, `futureExpenses`, `deliveries`, `categories`) lives strictly under `/users/{userId}/...` and carries `ownerId == request.auth.uid`.
2. **Parent Existence (Master Gate)**: Subcollection writes and reads require the parent `/users/{userId}` document to exist (`exists(/databases/$(database)/documents/users/$(userId))`) and `request.auth.uid == userId`.
3. **Path-Data Consistency**: Every subcollection document's `id` field must equal its path document ID wildcard, and `ownerId` must equal `userId` and `request.auth.uid`.
4. **Immutable Ownership & Creation Timestamps**: `ownerId`, `id`, `uid`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Strict Schema & Volumetric Bounds**: All strings enforce `.size()` limits, dates match `^\d{4}-\d{2}-\d{2}$`, IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128`), monetary centavos are positive integers (`> 0` and `<= 100000000000`), and shadow/unknown keys are rejected via `hasOnly()`.
6. **PII Privacy**: `/users/{userId}` only allows `get` by the owner (`isOwner(userId)`), with `allow list: if false;` to prevent user enumeration.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Read `/users/userA/transactions/exp-1` with `auth == null`.
2. **Cross-User Read**: User B (`uid: userB`) attempts `get` or `list` on `/users/userA/transactions`.
3. **Cross-User Write (Identity Spoofing)**: User B attempts to create `/users/userA/transactions/exp-1` with `ownerId: "userB"` or `ownerId: "userA"`.
4. **Shadow Field Injection**: User A creates a transaction with an unexpected key `isAdmin: true` or `bonusFlag: 1`.
5. **Path ID Poisoning**: User A writes `/users/userA/transactions/bad$id/extra` or a 500-character ID failing `^[a-zA-Z0-9_\-]+$`.
6. **Resource Exhaustion (1MB Description)**: User A writes a transaction with `description` of 50,000 characters (`> 240`).
7. **Negative / Zero / Float Amount**: User A writes a transaction with `amountCentavos: -500` or `12.34`.
8. **Malformed Date Injection**: User A writes a transaction with `date: "13/12/2026"` instead of `YYYY-MM-DD`.
9. **Client Timestamp Forgery**: User A writes `createdAt` or `updatedAt` with a forged past timestamp instead of `request.time`.
10. **Immutable Field Mutation**: User A updates a transaction trying to change `ownerId`, `id`, or `createdAt`.
11. **User Enumeration**: User A runs a `list` query on `/users` collection.
12. **Orphan Subcollection Write**: User A writes to `/users/userA/transactions/exp-1` when `/users/userA` does not exist.
