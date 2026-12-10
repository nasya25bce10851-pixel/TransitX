# TransitX Stage 8 — Real-Time Tracking & Local Simulation Guide

## Architecture Summary

1. **Deduplicated RTDB Subscription Engine (`client/src/utils/realtimeEngineCore.js` & `client/src/services/realtimeTrackingEngine.js`)**
   - Uses reference counting so all mounted views (Passenger Dashboard, Live Bus Map, Driver Console, Admin Dashboard, and Unified Fleet Monitor) share **a single active Firebase Realtime Database `onValue(/gps_live)` listener**.
   - Monitors `.info/connected` and browser `online`/`offline` events to expose live connection state (`connected`, `reconnecting`, `simulated_stream`, `unconfigured`) and resynchronize without creating duplicate listeners.
   - Detaches all listeners cleanly when the final subscriber unmounts (`activeRtdbListeners === 0`).
   - Maintains bounded per-vehicle **Journey History** checkpoints (`max 40` coordinates/speeds/headings per vehicle).

2. **Multi-Vehicle Corridor Simulator (`client/src/services/multiVehicleSimulator.js`)**
   - Advances all non-maintenance public & private vehicles simultaneously along their ordered route corridor polylines, updating latitude, longitude, compass heading, speed, accuracy, and timestamps without reloading the page.

3. **False-Alert Suppression (`client/src/utils/alertEngine.js`)**
   - Ignores speed spikes and route deviation candidates when GPS accuracy exceeds `150m`.
   - Applies an accuracy distance margin (`<= 0.5km`) for route deviation checks and a `30s–120s` signal grace window before raising critical `gps_lost` alerts.

## Running the Simulation Locally

### Option A — Automated CLI Verification (5+ Vehicles, Sync, Reconnect & Leak Checks)
```bash
npm run test:realtime
```

### Option B — Full Interactive Browser Simulation
1. Start the unified Express + Vite server:
   ```bash
   npm run dev
   ```
2. Open two browser tabs side by side:
   - **Tab 1 (Passenger View)**: Navigate to `/live-tracking`. Select **Public transportation** (or **All vehicles** when signed in as Admin/Driver) and click **Start Sim**.
   - **Tab 2 (Admin Monitor)**: Sign in as Admin and open `/admin/monitor`. Watch markers move simultaneously in-place across tabs via Firebase RTDB / `BroadcastChannel`, filter by viewing mode (`Public transportation`, `Private fleet`, `All vehicles`), vehicle type, or status, and test **Reconnect RTDB** or **Test Signal Loss**.
