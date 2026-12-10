# TransitX Stage 3 Security Specification

## 1. Data Invariants
1. No password, passwordHash, or secret credential field may ever exist in any Firestore document.
2. Self-registered users under `/users/{userId}` can only create their own document (`uid == request.auth.uid`) with `role == "passenger"` and empty `assignedVehicleId` / `assignedRouteId`.
3. Non-admin users cannot modify their `role`, `uid`, `email`, `assignedVehicleId`, `assignedRouteId`, or `createdAt` fields.
4. Only verified administrators (existing `/admins/{uid}` document or verified runtime bootstrap admin email) may grant driver/admin roles or edit `/admins/{adminId}` and full `/vehicles/{vehicleId}` metadata.
5. Reading `/users/{userId}` is restricted strictly to the document owner or an admin (PII isolation); listing `/users` is admin-only.
6. Drivers may only update trip state fields (`status`, `statusLabel`, `delayMinutes`, `currentStopIndex`, `updatedAt`) on vehicles explicitly assigned to their `request.auth.uid`.
7. Public vehicles (`visibility == "public"`) may be read by authenticated riders; private vehicles (`visibility == "private"`) are restricted to admins and assigned drivers.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Admin Registration**: `create /users/u1` with `{ role: "admin" }`.
2. **Self-Driver Registration**: `create /users/u1` with `{ role: "driver" }`.
3. **Password Field Storage**: `create /users/u1` with `{ password: "secret" }` (ghost field rejected by `hasOnly`).
4. **Role Escalation Update**: `update /users/u1` by `u1` changing `{ role: "admin" }`.
5. **Cross-User Profile Read (PII Leak)**: `get /users/u2` by `u1` (non-admin).
6. **Blanket Users List**: `list /users` by `u1` (non-admin).
7. **Admin Marker Forgery**: `create /admins/u1` by `u1` (non-admin).
8. **Spoofed Unverified Email Admin**: `get /users/u2` with token `email: "thakur.nasya@gmail.com"`, `email_verified: false`.
9. **Spoofed UID on Registration**: `create /users/u1` by `u2` with `{ uid: "u1" }`.
10. **Oversized String Poisoning**: `create /users/u1` with 2KB `displayName` string.
11. **Driver Updating Unassigned Vehicle**: `update /vehicles/TX-104` by driver whose UID does not match `assignedDriverUid`.
12. **Passenger Reading Private Fleet Vehicle**: `get /vehicles/TX-702` (`visibility: "private"`) by passenger `u1`.
