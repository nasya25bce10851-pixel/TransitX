# TransitX — Real-Time Transportation Tracking & Fleet Management System

TransitX is a full-stack public transit and commercial fleet operations platform that connects passengers, drivers, and dispatch administrators through real-time GPS tracking, role-based access control, interactive corridor maps, and operational intelligence.

---

## 1. Project Overview

TransitX unifies three coordinated operational workspaces in a single web application:

- **Passenger Experience:** Search public routes and stops, inspect live vehicle locations on an interactive OpenStreetMap/Leaflet map, view distance-and-speed-based approximate ETAs, and receive service notifications.
- **Driver Operations:** Authenticate securely, inspect assigned vehicle and corridor metadata, manage active trips (`start` / `complete`), broadcast real browser Geolocation updates (`navigator.geolocation.watchPosition`), or test with clearly labeled simulated GPS.
- **Admin Command Center:** Monitor public buses and private fleet vehicles on a unified live map, manage vehicles, routes, stops, and controlled driver provisioning, track KPI analytics with Recharts, and inspect deduplicated operational alerts.

---

## 2. Problem Statement

Urban public transit riders and private fleet coordinators often lack unified, reliable visibility into vehicle movement:

- Passengers struggle with opaque arrival estimates and disconnected route/stop schedules.
- Drivers need a simple, mobile-friendly workflow to bind trip lifecycle states to live vehicle telemetry without exposing unauthorized vehicle controls.
- Fleet administrators need a single console to separate public transit from private fleet assets, monitor route deviations or signal dropouts without alert fatigue, and enforce strict security boundaries across client and server layers.

TransitX addresses these gaps with a role-isolated architecture combining Firebase Authentication, Cloud Firestore, Firebase Realtime Database, and an Express verification API.

---

## 3. Features

### Passenger Application
- Route, destination, and stop search across public transit corridors.
- Interactive Leaflet + OpenStreetMap live map with vehicle markers, stop markers, route polylines, zoom controls, and floating vehicle inspection panels.
- Approximate ETA calculation from geodesic distance and live/demo speed (explicitly labeled as an estimate, not traffic-guaranteed).
- Upcoming stop lists, trip inspection views, service notifications, and user profile management.

### Driver Application & GPS Tracking
- Driver dashboard showing assigned vehicle, assigned route, trip status, and trip history.
- Trip workflow (`Start Trip` / `End Trip`) updating Firestore trip state and vehicle operational status.
- Browser Geolocation API (`navigator.geolocation.watchPosition`) with permission handling, accuracy reporting, reconnection recovery, watcher cleanup on unmount, and vehicle-ownership checks.
- Development/demo GPS simulator clearly badged as simulated telemetry.

### Admin Dashboard & Fleet Management
- Executive dashboard with KPI counters, corridor activity bar charts, operational status charts (Recharts), route statistics, and recent alerts.
- Full CRUD workflows with confirmation modals for vehicles, routes, stops, and controlled driver provisioning/assignments.
- Unified fleet monitor with viewing modes (`Public transportation`, `Private fleet`, `All vehicles`), status filters, and live vehicle details.
- Deduplicated operational alerts for route deviation, vehicle inactivity, GPS signal loss, unusual stoppages, and speed thresholds.

### Real-Time Tracking Engine
- Reference-counted singleton subscription engine synchronizing Firebase Realtime Database telemetry with local simulated fallback and multi-tab broadcast channels.
- In-place Leaflet marker updates (`setLatLng`) with heading indicators, journey breadcrumbs, and zero page reloads.
- Coarse-accuracy (`>150m`) and temporary signal-gap (`30s–120s`) suppression to prevent false operational alerts.

---

## 4. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 8, React Router 7, Tailwind CSS v4, Lucide React, Motion |
| **Maps & Charts** | Leaflet, OpenStreetMap tiles, Recharts |
| **Backend** | Node.js (ESM), Express 4, CORS, dotenv, Firebase Admin SDK (`firebase-admin`) |
| **Database & Auth** | Firebase Authentication (Email/Password + Google), Cloud Firestore, Firebase Realtime Database |
| **Deployment Targets** | Vercel (Frontend SPA), Render (Backend REST API), Firebase (Auth, Firestore, RTDB) |

---

## 5. Architecture

```text
+-----------------------------------------------------------------------+
|                       Browser Client (Vercel / Vite)                  |
|  React SPA + Leaflet Maps + Recharts + Firebase Auth/Firestore/RTDB   |
+-------------------+-----------------------------------+---------------+
                    | HTTPS + Bearer ID Token           | Firebase SDK
                    v                                   v
+---------------------------------------+   +---------------------------+
|     Express API Server (Render)       |   |     Firebase Platform     |
|  - /api/health                        |   |  - Firebase Auth          |
|  - /api/auth/me                       |   |  - Cloud Firestore        |
|  - /api/driver/assignment & gps       |   |    (firestore.rules +     |
|  - /api/admin/overview & mutations    |   |     firestore.indexes)    |
|  - Token verification via firebase-   |   |  - Realtime Database      |
|    admin JWKS + REST profile checks   |   |    (database.rules.json)  |
+---------------------------------------+   +---------------------------+
```

- **Local Unified Mode:** `npm run dev` runs `server.ts`, mounting Express `/api/*` routes alongside Vite middleware on port `3000`.
- **Local Split Mode:** `npm run dev:server` (port `5000`) + `npm run dev:client` (port `5173`, proxying `/api` to `localhost:5000`).
- **Production Split Mode:** Vercel serves the static SPA bundle from `dist/` and sends `/api/*` requests to Render via `VITE_API_BASE_URL`.

---

## 6. Folder Structure

```text
TransitX/
├── client/                         # React frontend workspace (Vite root)
│   ├── index.html
│   └── src/
│       ├── components/             # Auth guards, layout shell, Leaflet map, UI primitives
│       ├── config/                 # Firebase client SDK initialization (firebase.js)
│       ├── context/                # AuthContext & ThemeContext (light/dark)
│       ├── data/                   # Realistic demonstration dataset (seedDataset.js)
│       ├── hooks/                  # Real-time tracking & driver geolocation hooks
│       ├── layouts/                # AppShell & responsive navigation layout
│       ├── pages/                  # 19 route pages (Passenger, Driver, Admin, Auth)
│       ├── services/               # API client, Firestore/RTDB services, alert & tracking engines
│       └── utils/                  # ETA calculator, validators, real-time core engine
├── server/                         # Express backend API workspace
│   ├── scripts/                    # Stage 8 real-time & Stage 9 security audit test scripts
│   └── src/
│       ├── config/                 # Environment parser & firebase-admin verifier
│       ├── controllers/            # Health, auth, driver, and admin handlers
│       ├── middleware/             # Auth token verification, RBAC role guards, error handler
│       └── routes/                 # REST endpoint definitions
├── docs/                           # Architecture, database, and simulation docs
├── .env.example                    # Environment variable template
├── .gitignore                      # Excludes .env, service account keys, node_modules, dist
├── database.rules.json             # Firebase Realtime Database security rules & indexes
├── firebase-applet-config.json     # Public Firebase web/project configuration
├── firebase-blueprint.json         # Documented Firestore schema blueprint
├── firestore.indexes.json          # Composite Firestore query indexes
├── firestore.rules                 # Cloud Firestore security rules
├── package.json                    # Scripts and dependencies
├── render.yaml                     # Render Web Service deployment blueprint
├── server.ts                       # Unified Express + Vite dev/production server
├── vercel.json                     # Vercel SPA rewrite & build configuration
└── vite.config.ts                  # Vite config targeting client/ -> dist/
```

---

## 7. Installation Instructions

### Prerequisites
- Node.js `>= 20` and `npm`
- Git for Windows / macOS / Linux
- A Firebase project with Authentication, Firestore, and (optionally) Realtime Database enabled

### Install Dependencies
```bash
git clone https://github.com/nasya25bce10851-pixel/TransitX.git
cd TransitX
npm install
```

*(If running sub-packages directly or inspecting standalone manifests, dependencies are consolidated in the root `package.json` and mirrored in `server/package.json`.)*

---

## 8. Environment Variables

Copy `.env.example` to `.env` for local development. **Never commit `.env` or secret credentials.**

| Variable | Where Used | Required | Description |
| --- | --- | --- | --- |
| `PORT` | Unified server / Render | Auto in cloud | HTTP port (`3000` locally; injected automatically by Render in production). |
| `SERVER_PORT` | Local standalone backend | Local only | Standalone Express port (`5000`). Ignored in `NODE_ENV=production` when `PORT` is set. |
| `NODE_ENV` | Backend (`Render`) | Yes (`production`) | Set to `production` on Render; omits stack traces from error responses. |
| `CLIENT_ORIGIN` | Backend (`Render`) | Yes in prod | Comma-separated allowed frontend origins for CORS (e.g., `https://your-app.vercel.app`). |
| `VITE_API_BASE_URL` | Frontend (`Vercel`) | Yes in prod | Full backend URL on Vercel (e.g., `https://your-api.onrender.com`). Leave empty locally to use `/api` proxy or same-origin. |
| `VITE_FIREBASE_DATABASE_URL` | Frontend (Optional) | If RTDB active | Firebase Realtime Database URL if not included in `firebase-applet-config.json`. |

> **Note:** `firebase-applet-config.json` holds only public Firebase Web App identifiers (`projectId`, `appId`, `apiKey`, `authDomain`, `firestoreDatabaseId`)—never private Admin service account credentials.

---

## 9. Firebase Setup

1. **Authentication Providers:**
   - Enable **Email/Password** (and **Google** if desired) in Firebase Console -> Authentication -> Sign-in method.
   - Under **Authentication -> Settings -> Authorized domains**, add `localhost` (for development) and your production Vercel domain (`your-app.vercel.app`) plus any custom domain.
2. **Firestore Security Rules & Indexes:**
   - Deploy `firestore.rules` and `firestore.indexes.json` using Firebase CLI (`firebase deploy --only firestore`).
   - Rules enforce default deny-all, verified-email admin authorization, role-based access (`passenger`, `driver`, `admin`), and driver/vehicle ownership checks.
3. **Realtime Database Rules (if live RTDB telemetry is enabled):**
   - Deploy `database.rules.json` (`firebase deploy --only database`).
   - Non-admin root reads on `/gps_live` are restricted to `orderByChild('visibility')` + `equalTo('public')`, preventing unauthorized reads of private fleet telemetry.
   - Driver GPS writes are restricted to the driver's assigned vehicle ID in `/driver_assignments/<uid>`.
4. **Never expose private service accounts:**
   - Backend JWT verification uses `firebase-admin/auth` public Google JWKS certificates with `projectId` from `firebase-applet-config.json`, avoiding any need to store or deploy private service account JSON files.

---

## 10. Local Development

### Option A — Unified Full-Stack Server (Recommended)
```bash
npm run dev
```
Open `http://localhost:3000`.

### Option B — Separate Backend & Frontend Servers
```bash
# Terminal 1 (Backend on http://localhost:5000)
npm run dev:server

# Terminal 2 (Frontend on http://localhost:5173 with /api proxy)
npm run dev:client
```

### Verification Commands
```bash
npm run lint           # TypeScript type-check (tsc --noEmit)
npm run build          # Production Vite build -> dist/
npm run test:realtime  # Real-time engine & 18-vehicle simulation check
node server/scripts/testStage9Audit.mjs  # Stage 9 security & integration checks
```

---

## 11. Sample Data

TransitX includes a realistic demonstration dataset (`client/src/data/seedDataset.js`) clearly flagged with `isSampleData: true`:

- **10** public transit buses
- **10** private/commercial fleet vehicles
- **5** transit corridors/routes
- **20** mapped stops
- **10** driver provisioning records
- **5** sample trips, plus organizations and service notifications

Administrators can inspect, validate, and idempotently import sample data via `/admin/database` (`DatabaseSeedPage`). Sample records are never presented as real live vehicles.

---

## 12. GPS Simulation

- **Real Browser GPS:** Drivers starting an active trip use `navigator.geolocation.watchPosition` to broadcast genuine device coordinates (`gpsSource: 'real'`) when location permission is granted.
- **Simulated GPS:** Development and live multi-vehicle demos use `multiVehicleSimulator.js` (`gpsSource: 'simulated'`, badged `SIM` in map markers and telemetry cards) so fleet motion, ETAs, and alerts can be demonstrated without physical buses on the road.
- **Browser Lifecycle Limitation:** Browser-based `watchPosition` tracking stops or throttles when the browser tab is closed, backgrounded aggressively, or the mobile device suspends the page. Native background tracking requires a dedicated mobile app.

---

## 13. Deployment

### Frontend Deployment (Vercel)
`vercel.json` is preconfigured at the repository root:
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Routing Fallback:** All routes rewrite to `/index.html` so direct refreshes on `/passenger`, `/driver`, `/admin`, or `/routes/RT-101` work without 404 errors.
- **Vercel Environment Variables:**
  - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com`
  - `VITE_FIREBASE_DATABASE_URL` = *(optional, only if using a custom RTDB instance)*

### Backend Deployment (Render)
`render.yaml` is preconfigured at the repository root (Root Directory `.`):
- **Build Command:** `npm install`
- **Start Command:** `npm run start:server`
- **Health Check Path:** `/api/health`
- **Render Environment Variables:**
  - `NODE_ENV` = `production`
  - `CLIENT_ORIGIN` = `https://<your-vercel-domain>.vercel.app` *(comma-separated if adding preview or custom domains)*

### Post-Deploy Verification Checklist
1. Visit `https://<your-render-service>.onrender.com/api/health` and verify HTTP `200` with `"status": "ok"`.
2. Add `<your-vercel-domain>.vercel.app` to **Firebase Console -> Authentication -> Settings -> Authorized domains**.
3. Open `https://<your-vercel-domain>.vercel.app`, test light/dark themes, sign in, refresh `/passenger` or `/live-tracking`, and verify API calls succeed in browser DevTools with no CORS errors.

---

## 14. Security Considerations

- **No Self-Service Admin Registration:** Public signup creates `passenger` profiles only; `firestore.rules` blocks client-side role escalation (`role == 'admin'`) and password storage in Firestore.
- **Verified Admin Enforcement:** Privileged Firestore, RTDB, and Express mutations verify `email_verified` admin status and valid Firebase ID tokens (`Authorization: Bearer <token>`).
- **Assigned-Vehicle GPS Guard:** Both Express (`/api/driver/gps`) and `database.rules.json` restrict drivers to updating telemetry only for their assigned vehicle.
- **Strict CORS & Headers:** `server/src/app.js` validates origins against an explicit allowlist, disables `X-Powered-By`, and sets `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- **XSS Hardening:** Map marker HTML escapes vehicle identifiers and clamps numeric speed/heading values before rendering.

---

## 15. Known Limitations

- **Free-Tier Cold Starts (Render):** Render free web services spin down after inactivity; the first API request after idle time may take 30–50 seconds.
- **Browser Geolocation Constraints:** Live driver GPS requires an active foreground browser session and HTTPS; background tracking when the browser is closed is not supported on web alone.
- **Approximate ETAs:** Arrival estimates use geodesic distance and current/nominal speed; they do not integrate live road-traffic feeds or signal timing.
- **Realtime Database Provisioning:** If `databaseURL` is not configured in `firebase-applet-config.json` or `VITE_FIREBASE_DATABASE_URL`, live telemetry runs via the local simulation / multi-tab engine and labels data as simulated.
- **Header Bell vs. Notifications Page:** The top header quick-bell displays initial session notices while `/notifications` persists read state with Firestore and `localStorage`.
