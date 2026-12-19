# Brain Strom Firestore Security Specification

## Data Invariants
1. Every document in `/users/{userId}`, `/departments/{deptId}`, `/sessions/{sessionId}`, and `/reports/{reportId}` belongs strictly to a single authenticated, email-verified user (`userId == request.auth.uid`).
2. Users can never read, list, create, update, or delete any document where `userId != request.auth.uid`.
3. `userId` and `createdAt` are immutable once created.
4. `createdAt` and `updatedAt` are validated strictly against `request.time` server timestamps.
5. Every string and array field enforces strict `.size()` bounds to prevent resource exhaustion attacks.
6. Document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters.

## Adversarial Payloads Tested ("Dirty Dozen")
1. Unauthenticated read/write to `/sessions/{id}` -> `PERMISSION_DENIED`.
2. Authenticated user reading another user's `/users/{otherUid}` -> `PERMISSION_DENIED`.
3. Authenticated user listing `/sessions` without `where('userId', '==', uid)` -> `PERMISSION_DENIED`.
4. Creating a department with `userId` set to another UID -> `PERMISSION_DENIED`.
5. Creating a session with unverified email (`email_verified: false`) -> `PERMISSION_DENIED`.
6. Injecting shadow field (`isAdmin: true`) into `/users/{uid}` -> `PERMISSION_DENIED`.
7. Updating a session to mutate `userId` or `createdAt` -> `PERMISSION_DENIED`.
8. Updating a completed session's `initialStatement` or reverting `status` to `draft` -> `PERMISSION_DENIED`.
9. Injecting oversized >128 char document ID -> `PERMISSION_DENIED`.
10. Injecting oversized >4000 char `initialStatement` -> `PERMISSION_DENIED`.
11. Supplying spoofed past/future `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
12. Creating a report with >50 `departmentIds` -> `PERMISSION_DENIED`.
