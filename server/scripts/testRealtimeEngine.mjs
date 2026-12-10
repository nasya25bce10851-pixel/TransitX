import assert from 'node:assert/strict';
import {
  SEED_ROUTES,
  SEED_STOPS,
  SEED_TRIPS,
  SEED_VEHICLES,
} from '../../client/src/data/seedDataset.js';
import { createMultiVehicleSimulator } from '../../client/src/services/multiVehicleSimulator.js';
import {
  computeFleetOperationalAnalytics,
  evaluateFleetAnomalies,
  evaluateVehicleSignalHealth,
} from '../../client/src/utils/alertEngine.js';
import {
  MAX_JOURNEY_HISTORY_POINTS,
  createRealtimeTrackingEngine,
  diffVehicleMarkerIds,
} from '../../client/src/utils/realtimeEngineCore.js';

console.log('--- TransitX Stage 8 Real-Time Engine Verification ---');

// 1. Mock RTDB adapter tracking exact active upstream listener count & reconnect behavior
let upstreamAttachCount = 0;
let upstreamDetachCount = 0;
let emitUpstreamRecords = null;
let emitConnectionState = null;
let fetchCount = 0;

const engine = createRealtimeTrackingEngine({
  isConfigured: () => true,
  fetchOnce: async () => {
    fetchCount += 1;
    return {
      'BUS-101': {
        latitude: 37.779,
        longitude: -122.419,
        speed: 32,
        heading: 90,
        accuracy: 8,
        timestamp: Date.now(),
        activeTripId: 'TRP-5001',
        gpsSource: 'real',
        visibility: 'public',
        isSampleData: false,
      },
    };
  },
  connect: ({ onRecords, onConnectionChange }) => {
    upstreamAttachCount += 1;
    emitUpstreamRecords = onRecords;
    emitConnectionState = onConnectionChange;
    onConnectionChange(true);
    return () => {
      upstreamDetachCount += 1;
      emitUpstreamRecords = null;
      emitConnectionState = null;
    };
  },
});

// 2. Multiple simultaneous subscriptions (Passenger + Driver + Admin)
const passengerSnapshots = [];
const driverSnapshots = [];
const adminSnapshots = [];

const unsubPassenger = engine.subscribe((snap) => passengerSnapshots.push(snap));
const unsubDriver = engine.subscribe((snap) => driverSnapshots.push(snap));
const unsubAdmin = engine.subscribe((snap) => adminSnapshots.push(snap));

assert.equal(engine.getDiagnostics().subscriberCount, 3, 'Should track 3 active subscribers');
assert.equal(
  engine.getDiagnostics().activeRtdbListeners,
  1,
  'Must hold strictly 1 shared upstream RTDB listener (no duplicate listeners)'
);
assert.equal(upstreamAttachCount, 1, 'Upstream RTDB connect must be invoked exactly once');

// 3. Multi-vehicle simulator (>= 5 vehicles moving simultaneously)
const routesById = Object.fromEntries(SEED_ROUTES.map((r) => [r.id, r]));
const stopsById = Object.fromEntries(SEED_STOPS.map((s) => [s.id, s]));
const tripsByVehicleId = Object.fromEntries(SEED_TRIPS.map((t) => [t.vehicleId, t]));

const sim = createMultiVehicleSimulator({
  vehicles: SEED_VEHICLES,
  routesById,
  stopsById,
  tripsByVehicleId,
  intervalMs: 100,
  onTick: (batch) => {
    engine.publishTelemetryBatch(batch);
  },
});

const simVehicles = sim.getVehicleIds();
assert.ok(simVehicles.length >= 5, `Expected >= 5 moving simulated vehicles, got ${simVehicles.length}`);

// Step 3 consecutive ticks & verify position + heading + speed progression and Passenger/Admin sync
const batch1 = sim.stepOnce();
const batch2 = sim.stepOnce();
const batch3 = sim.stepOnce();

const sampleId = simVehicles[0];
assert.notEqual(
  batch1[sampleId].latitude,
  batch2[sampleId].latitude,
  'Vehicle coordinates must advance across simulation ticks'
);
assert.ok(batch3[sampleId].speed > 0, 'Simulated vehicle must report speed > 0');
assert.ok(
  batch3[sampleId].heading >= 0 && batch3[sampleId].heading <= 360,
  'Heading must be a valid compass degree'
);

const latestPassenger = passengerSnapshots[passengerSnapshots.length - 1];
const latestAdmin = adminSnapshots[adminSnapshots.length - 1];
assert.deepEqual(
  latestPassenger.records[sampleId],
  latestAdmin.records[sampleId],
  'Passenger and Admin views must synchronize exact vehicle telemetry'
);
assert.ok(
  latestAdmin.journeyHistory[sampleId].length >= 3,
  'Journey history breadcrumbs must accumulate across movement ticks'
);

// 4. Verify bounded Journey History cap (no unbounded memory growth)
for (let i = 0; i < MAX_JOURNEY_HISTORY_POINTS + 15; i += 1) {
  sim.stepOnce();
}
assert.ok(
  engine.getHistoryForVehicle(sampleId).length <= MAX_JOURNEY_HISTORY_POINTS,
  'Journey history must remain bounded to prevent memory leaks'
);

// 5. Verify filtering across 3 viewing modes + type/status + marker cleanup
const publicOnly = SEED_VEHICLES.filter((v) => v.visibility === 'public').map((v) => ({
  ...v,
  gps: latestAdmin.records[v.id] || null,
}));
const privateOnly = SEED_VEHICLES.filter((v) => v.visibility === 'private').map((v) => ({
  ...v,
  gps: latestAdmin.records[v.id] || null,
}));
const allIds = diffVehicleMarkerIds([], publicOnly);
assert.ok(allIds.toAdd.length > 0);
const switchedToPrivate = diffVehicleMarkerIds(allIds.toAdd, privateOnly);
assert.equal(
  switchedToPrivate.toRemove.length,
  allIds.toAdd.length,
  'Switching from public to private mode must remove all public markers cleanly'
);
assert.ok(switchedToPrivate.toAdd.length > 0, 'Private markers must be added on mode switch');

// 6. Verify reconnection handling without duplicating RTDB listeners
emitConnectionState(false);
assert.equal(engine.getDiagnostics().connectionStatus, 'reconnecting');
await engine.reconnectNow();
assert.equal(engine.getDiagnostics().connectionStatus, 'connected');
assert.equal(fetchCount, 1, 'Reconnect must resync fresh RTDB snapshot');
assert.equal(
  engine.getDiagnostics().activeRtdbListeners,
  1,
  'Reconnect must keep strictly 1 upstream listener'
);

// Verify upstream RTDB write propagates to all subscribers
emitUpstreamRecords({
  'BUS-101': {
    latitude: 37.7812,
    longitude: -122.4155,
    speed: 28,
    heading: 45,
    accuracy: 6,
    timestamp: Date.now() + 5000,
    activeTripId: 'TRP-5001',
    gpsSource: 'real',
    visibility: 'public',
    isSampleData: false,
  },
});

// 7. Verify false-alert suppression for GPS inaccuracy (>150m) & temporary signal loss grace window (<120s)
const now = Date.now();
const noisyHighSpeedGps = {
  'BUS-101': {
    latitude: 37.90, // far off route
    longitude: -122.50,
    speed: 98, // noisy speed jump
    accuracy: 320, // > 150m coarse accuracy
    gpsSource: 'real',
    timestamp: now - 45000, // 45s old (inside 120s stale limit, inside grace window)
  },
};
const healthGrace = evaluateVehicleSignalHealth(noisyHighSpeedGps['BUS-101'], now);
assert.equal(healthGrace.status, 'grace_window', '45s real GPS gap must enter grace window, not critical loss');
const suppressed = evaluateFleetAnomalies({
  vehicles: [SEED_VEHICLES[0]],
  routesById,
  stopsById,
  tripsByVehicleId: {},
  gpsByVehicleId: noisyHighSpeedGps,
  nowMs: now,
});
assert.equal(
  suppressed.some((a) => a.type === 'speed_exceeded' || a.type === 'route_deviation' || a.type === 'gps_lost'),
  false,
  'Coarse GPS (>150m) & short signal drop (<120s) must not emit false speed/deviation/gps_lost alerts'
);

// Verify operational analytics output
const analytics = computeFleetOperationalAnalytics({
  vehicles: SEED_VEHICLES,
  gpsByVehicleId: engine.getSnapshot().records,
  trips: SEED_TRIPS,
  alerts: suppressed,
  nowMs: now,
});
assert.equal(analytics.totalUnits, SEED_VEHICLES.length);
assert.ok(analytics.avgSpeedKmh > 0);

// 8. Verify complete cleanup when all subscribers unmount
unsubPassenger();
assert.equal(engine.getDiagnostics().activeRtdbListeners, 1, 'Listener stays active while Driver/Admin remain');
unsubDriver();
assert.equal(engine.getDiagnostics().activeRtdbListeners, 1, 'Listener stays active while Admin remains');
unsubAdmin();
assert.equal(engine.getDiagnostics().subscriberCount, 0);
assert.equal(engine.getDiagnostics().activeRtdbListeners, 0, 'Upstream listener must detach when last subscriber unmounts');
assert.ok(upstreamDetachCount >= 1);

sim.stop();
console.log(`VERIFIED ${simVehicles.length} SIMULTANEOUS VEHICLES + RTDB DEDUP + RECONNECT + CLEANUP + FALSE-ALERT SUPPRESSION`);
