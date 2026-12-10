# TransitX Stage 4 — Database Architecture, Security Rules & Seed Guide

## 1. Storage Split: Firestore vs. Firebase Realtime Database

TransitX separates persistent relational domain state from high-frequency telemetry:

- **Cloud Firestore (`ai-studio-transitx-4406305c-fdf1-4c6c-9d57-8e892d40cd5a`)**: Stores structured, queryable entities across 8 primary collections (`users`, `organizations`, `routes`, `stops`, `drivers`, `vehicles`, `trips`, `notifications`) plus controlled `admins` allowlist markers.
- **Firebase Realtime Database (`/gps_live/{vehicleId}`)**: Stores low-latency live or simulated GPS telemetry packets keyed by `vehicleId`.

All Stage 4 demonstration records explicitly set `isSampleData: true` (and `gpsSource: "simulated"` in RTDB) so sample vehicles are never represented as real live transit units.

---

## 2. Firestore Collection Schemas

### 2.1 `users/{uid}`
- `uid` (`string`): Firebase Auth UID
- `email` (`string`): Verified/registered email address
- `displayName` (`string`, 1–80 chars)
- `role` (`"passenger" | "driver" | "admin"`): Self-registration strictly locked to `"passenger"`
- `assignedVehicleId` (`string`): Linked vehicle ID for drivers (`""` otherwise)
- `assignedRouteId` (`string`): Linked route ID for drivers (`""` otherwise)
- `organizationId` (`string`, optional): Assigned organization ID
- `createdAt`, `updatedAt` (`timestamp`)
- *Security invariant*: Never stores passwords or credential secrets.

### 2.2 `organizations/{organizationId}`
- `id` (`string`), `code` (`string`), `name` (`string`)
- `type` (`"public_authority" | "private_enterprise" | "commercial_fleet"`)
- `visibilityScope` (`"public" | "private"`)
- `contactEmail` (`string`), `active` (`boolean`), `isSampleData` (`boolean`), `updatedAt` (`timestamp`)

### 2.3 `routes/{routeId}`
- `id` (`string`), `code` (`string`), `name` (`string`)
- `organizationId` (`string` -> `organizations/{id}`)
- `visibility` (`"public" | "private"`)
- `mode` (`"Public Bus" | "Electric Bus" | "Corporate Shuttle" | "Commercial Van"`)
- `color` (`string`), `headwayMinutes` (`number`), `stopIds` (`string[]` -> `stops/{id}`)
- `active` (`boolean`), `isSampleData` (`boolean`), `updatedAt` (`timestamp`)

### 2.4 `stops/{stopId}`
- `id` (`string`), `code` (`string`), `name` (`string`)
- `routeIds` (`string[]` -> `routes/{id}`)
- `latitude` (`number`, `-90..90`), `longitude` (`number`, `-180..180`)
- `zone` (`string`), `visibility` (`"public" | "private"`), `accessible` (`boolean`)
- `isSampleData` (`boolean`), `updatedAt` (`timestamp`)

### 2.5 `drivers/{driverId}`
- `id` (`string`), `employeeCode` (`string`), `displayName` (`string`), `licenseNumber` (`string`, PII protected)
- `linkedUserUid` (`string` -> optional link to `users/{uid}`)
- `organizationId` (`string` -> `organizations/{id}`)
- `assignedVehicleId` (`string` -> `vehicles/{id}`), `assignedRouteId` (`string` -> `routes/{id}`)
- `shiftWindow` (`string`), `status` (`"available" | "on_duty" | "off_duty"`)
- `isSampleData` (`boolean`), `updatedAt` (`timestamp`)

### 2.6 `vehicles/{vehicleId}`
- `id` (`string` — Vehicle ID, e.g., `BUS-101`, `PRV-201`)
- `registrationNumber` (`string` — Plate/fleet registration, e.g., `TX-PUB-101`)
- `vehicleType` (`"Public Bus" | "Electric Bus" | "Corporate Shuttle" | "Commercial Van"`)
- `model` (`string`)
- `assignedDriverId` (`string` -> `drivers/{id}` or Auth UID)
- `assignedRouteId` (`string` -> `routes/{id}`)
- `organizationId` (`string` -> `organizations/{id}`)
- `operationalStatus` (`"in_service" | "delayed" | "charging" | "maintenance" | "standby"`)
- `visibility` (`"public" | "private"`)
- `capacity` (`integer`, 1–300), `batteryPct` (`number`, 0–100)
- `isSampleData` (`boolean`), `updatedAt` (`timestamp`)

### 2.7 `trips/{tripId}`
- `id` (`string`), `vehicleId` (`string` -> `vehicles/{id}`), `routeId` (`string` -> `routes/{id}`)
- `driverId` (`string` -> `drivers/{id}` or Auth UID), `organizationId` (`string` -> `organizations/{id}`)
- `visibility` (`"public" | "private"`), `status` (`"scheduled" | "in_progress" | "completed" | "delayed"`)
- `currentStopIndex` (`integer`), `delayMinutes` (`number`)
- `isSampleData` (`boolean`), `startedAt` (`timestamp`), `updatedAt` (`timestamp`)

### 2.8 `notifications/{notificationId}`
- `id` (`string`), `recipientUid` (`string`), `targetRole` (`"passenger" | "driver" | "admin"`)
- `severity` (`"info" | "warning" | "critical"`), `title` (`string`), `message` (`string`)
- `relatedVehicleId` (`string`), `read` (`boolean`), `isSampleData` (`boolean`), `createdAt` (`timestamp`)

---

## 3. Firebase Realtime Database GPS Schema (`/gps_live/{vehicleId}`)

Each node under `/gps_live/{vehicleId}` represents the current position packet for a single vehicle:

```json
{
  "latitude": 37.7782,
  "longitude": -122.4271,
  "speed": 41,
  "heading": 52,
  "accuracy": 4.2,
  "timestamp": 1765240000000,
  "activeTripId": "TRP-501",
  "gpsSource": "simulated",
  "visibility": "public",
  "isSampleData": true
}
```

- `gpsSource`: Strictly `"real"` or `"simulated"`.
- `isSampleData`: `true` for demonstration units, `false` only for verified hardware telemetry.

---

## 4. Collection Relationships

```text
organizations (1) ──< routes (N) >──< stops (N)
       │                │
       │                ├──< vehicles (N) ──(1:1)── rtdb:/gps_live/{vehicleId}
       │                │        │
       └──< drivers (N) ┘        ├──< trips (N)
              │                  └──< notifications (N)
         (linkedUserUid)
              │
            users/{uid} ──(allowlist)── admins/{uid}
```

1. **Organizations anchor visibility**: Public agencies (`ORG-METRO`, `visibilityScope: "public"`) own public routes and buses; private/commercial organizations (`ORG-BIOMED`, `ORG-HARBOR`, `visibilityScope: "private"`) own private shuttles and commercial vans.
2. **Routes and Stops form a many-to-many graph**: Each route lists ordered `stopIds`, and interchange stops (e.g., `STP-03` Central Interchange) reference multiple `routeIds`.
3. **Vehicles tie Drivers, Routes, and Organizations together**: `vehicles/{id}` links `assignedDriverId`, `assignedRouteId`, and `organizationId`.
4. **Trips capture active runs**: `trips/{id}` binds a `vehicleId`, `routeId`, and `driverId`, and RTDB `/gps_live/{vehicleId}` references `activeTripId` for live position streams.

---

## 5. Security Rules & Composite Indexes

### Firestore Rules (`/firestore.rules`)
- Default deny (`match /{document=**} { allow read, write: if false; }`).
- **Role & PII Isolation**: `users/{uid}` readable only by owner or verified admin; `drivers/{id}` readable only by admin or `linkedUserUid == request.auth.uid` (protecting license numbers).
- **Visibility Partitioning**: `routes`, `stops`, `vehicles`, `trips`, and `organizations` allow authenticated read access to `"public"` documents while confining `"private"` fleet data to admins and assigned drivers.
- **Schema & Relational Integrity**: `hasAll` + `hasOnly` field allowlists on every collection, `exists(...)` parent organization/vehicle/route checks on creation, `request.time` server timestamp enforcement, and field-level `affectedKeys().hasOnly(...)` restrictions for driver telemetry updates.

### Realtime Database Rules (`/database.rules.json`)
- Denies root read/write.
- Indexes `/gps_live` on `["activeTripId", "visibility", "gpsSource", "timestamp"]`.
- Validates every coordinate (`-90..90`, `-180..180`), `speed` (`0..200`), `heading` (`0..360`), `accuracy > 0`, `gpsSource in ["real", "simulated"]`, `visibility in ["public", "private"]`, and `isSampleData` boolean.

### Firestore Composite Indexes (`/firestore.indexes.json`)
- `vehicles`: `(visibility ASC, operationalStatus ASC, updatedAt DESC)` and `(organizationId ASC, assignedRouteId ASC)`
- `routes`: `(visibility ASC, active ASC, code ASC)`
- `stops`: `(visibility ASC, routeIds ARRAY_CONTAINS)`
- `drivers`: `(organizationId ASC, status ASC)`
- `trips`: `(visibility ASC, status ASC, updatedAt DESC)`
- `notifications`: `(recipientUid ASC, read ASC, createdAt DESC)`

---

## 6. Safe Seed / Import Process & Realtime Database Setup

1. **Pre-write validation (`client/src/utils/validators.js`)**: `validateSeedBundle()` validates all 68 Firestore documents (3 organizations, 5 routes, 20 stops, 10 drivers, 10 public buses, 10 private/commercial vehicles, 5 trips, 5 notifications) and 20 RTDB GPS packets before any write occurs.
2. **Idempotent batch import (`client/src/services/seedService.js`)**: `runSafeSeedImport()` reads existing document IDs per collection and skips already-imported IDs, preventing duplicate records on repeated runs. Writes commit in topological order (`organizations` -> `routes` & `stops` -> `drivers` & `vehicles` -> `trips` & `notifications`).
3. **Admin UI (`/admin/database`)**: Sign in as an Admin and open **Database Seed** in the sidebar to run validation, execute idempotent imports, inspect live Firestore document counts, and inspect sample records.
4. **Optional Realtime Database activation**:
   - In Firebase Console for project `analog-partition-r1w5c`, enable **Realtime Database** and apply `/database.rules.json`.
   - Set `VITE_FIREBASE_DATABASE_URL` in your environment to your project's Realtime Database URL so `/gps_live` syncs live alongside Firestore.
