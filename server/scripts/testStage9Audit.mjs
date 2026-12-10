import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SEED_DRIVERS,
  SEED_ROUTES,
  SEED_STOPS,
  SEED_TRIPS,
  SEED_VEHICLES,
} from '../../client/src/data/seedDataset.js';
import { calculateApproximateEta } from '../../client/src/utils/etaCalculator.js';
import { createRealtimeTrackingEngine } from '../../client/src/utils/realtimeEngineCore.js';
import {
  validateDriverRecord,
  validateGpsRecord,
  validateSeedBundle,
  validateTrip,
  validateVehicle,
} from '../../client/src/utils/validators.js';
import { publishDriverGpsUpdate } from '../src/controllers/protectedController.js';
import { requireRole } from '../src/middleware/authMiddleware.js';

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

console.log('--- TransitX Stage 9 QA & Security Audit Tests ---');

// 1. Verify database.rules.json security invariants
const dbRules = JSON.parse(fs.readFileSync('database.rules.json', 'utf8'));
assert.equal(dbRules.rules['.read'], false);
assert.equal(dbRules.rules['.write'], false);
assert.ok(
  dbRules.rules.driver_assignments.$uid['.write'].includes('auth.token.email_verified == true'),
  'RTDB admin write rule must verify email_verified'
);
assert.ok(
  dbRules.rules.gps_live['.read'].includes("query.equalTo == 'public'"),
  'RTDB gps_live root read must restrict non-admins to public visibility queries'
);
assert.ok(
  dbRules.rules.gps_live.$vehicleId['.write'].includes('auth.token.email_verified == true'),
  'RTDB gps_live write rule must verify email_verified on admin token'
);

// 2. Verify Role Middleware RBAC enforcement (Passenger vs Driver vs Admin)
{
  const adminGuard = requireRole(['admin']);
  const driverGuard = requireRole(['driver', 'admin']);

  const resP = mockRes();
  let nextCalled = false;
  adminGuard({ user: { uid: 'u1', role: 'passenger' } }, resP, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(resP.statusCode, 403, 'Passenger must be denied admin endpoint');

  const resD = mockRes();
  adminGuard({ user: { uid: 'u2', role: 'driver' } }, resD, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(resD.statusCode, 403, 'Driver must be denied admin endpoint');

  const resPD = mockRes();
  driverGuard({ user: { uid: 'u1', role: 'passenger' } }, resPD, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(resPD.statusCode, 403, 'Passenger must be denied driver GPS endpoint');
}

// 3. Verify Assigned-Vehicle-Only Driver GPS Authorization + Input Validation
{
  const driverReqUnauthorized = {
    user: { uid: 'drv-uid-1', role: 'driver', assignedVehicleId: 'BUS-101' },
    body: {
      vehicleId: 'BUS-102', // unassigned vehicle attempt
      latitude: 37.778,
      longitude: -122.419,
      speed: 25,
      heading: 90,
      accuracy: 10,
      gpsSource: 'real',
    },
  };
  const resUnauth = mockRes();
  publishDriverGpsUpdate(driverReqUnauthorized, resUnauth);
  assert.equal(resUnauth.statusCode, 403, 'Driver must not update unassigned vehicle');

  const xssAttemptReq = {
    user: { uid: 'adm-uid', role: 'admin', assignedVehicleId: '' },
    body: {
      vehicleId: '<img src=x onerror=alert(1)>',
      latitude: 37.778,
      longitude: -122.419,
      speed: 25,
      heading: 90,
      accuracy: 10,
    },
  };
  const resXss = mockRes();
  publishDriverGpsUpdate(xssAttemptReq, resXss);
  assert.equal(resXss.statusCode, 400, 'Malformed/XSS vehicleId must be rejected by server');

  const validDriverReq = {
    user: { uid: 'drv-uid-1', role: 'driver', assignedVehicleId: 'BUS-101' },
    body: {
      vehicleId: 'BUS-101',
      latitude: 37.779,
      longitude: -122.418,
      speed: 28,
      heading: 85,
      accuracy: 8,
      activeTripId: 'TRP-9001',
      gpsSource: 'real',
      visibility: 'public',
      isSampleData: false,
    },
  };
  const resOk = mockRes();
  publishDriverGpsUpdate(validDriverReq, resOk);
  assert.equal(resOk.statusCode, 200);
  assert.equal(resOk.body.authorized, true);
}

// 4. Verify Integration Journeys 1-10 Data & Engine Sync
{
  // Journey 1 & 2: Passenger searches public bus & views map location + ETA
  const publicBuses = SEED_VEHICLES.filter((v) => v.visibility === 'public');
  const foundBus = publicBuses.find((v) => v.id === 'BUS-101');
  assert.ok(foundBus);
  const stop = SEED_STOPS[0];
  const eta = calculateApproximateEta({
    vehicleLat: 37.776,
    vehicleLng: -122.419,
    stopLat: stop.latitude,
    stopLng: stop.longitude,
    speedKmh: 28,
  });
  assert.equal(eta.available, true);

  // Journey 3-7: Driver starts trip -> shares GPS -> Passenger & Admin see real-time updates
  const engine = createRealtimeTrackingEngine({ isConfigured: () => false });
  const passengerSeen = [];
  const adminSeen = [];
  const u1 = engine.subscribe((s) => passengerSeen.push(s));
  const u2 = engine.subscribe((s) => adminSeen.push(s));

  const tripDraft = {
    id: 'TRP-TEST-1',
    vehicleId: 'BUS-101',
    routeId: 'RT-101',
    driverId: 'drv-uid-1',
    organizationId: 'ORG-METRO',
    visibility: 'public',
    status: 'in_progress',
    currentStopIndex: 0,
    delayMinutes: 0,
    isSampleData: false,
  };
  assert.equal(validateTrip(tripDraft).valid, true);

  const driverGps = {
    latitude: 37.7805,
    longitude: -122.4165,
    speed: 31,
    heading: 72,
    accuracy: 9,
    timestamp: Date.now(),
    activeTripId: tripDraft.id,
    gpsSource: 'real',
    visibility: 'public',
    isSampleData: false,
  };
  assert.equal(validateGpsRecord(driverGps, 'BUS-101').valid, true);
  engine.publishTelemetryBatch({ 'BUS-101': driverGps });

  assert.equal(passengerSeen[passengerSeen.length - 1].records['BUS-101'].latitude, 37.7805);
  assert.equal(adminSeen[adminSeen.length - 1].records['BUS-101'].latitude, 37.7805);
  u1();
  u2();

  // Journey 8-10: Admin adds vehicle, assigns driver & route, driver completes trip
  const newVehicle = {
    id: 'BUS-999',
    registrationNumber: 'TX-QA-999',
    vehicleType: 'Electric Bus',
    model: 'Proterra ZX5',
    assignedDriverId: SEED_DRIVERS[0].id,
    assignedRouteId: SEED_ROUTES[0].id,
    organizationId: 'ORG-METRO',
    operationalStatus: 'in_service',
    visibility: 'public',
    capacity: 48,
    batteryPct: 95,
    isSampleData: false,
  };
  assert.equal(validateVehicle(newVehicle).valid, true);
  assert.equal(
    validateDriverRecord({
      ...SEED_DRIVERS[0],
      assignedVehicleId: newVehicle.id,
      assignedRouteId: SEED_ROUTES[0].id,
    }).valid,
    true
  );
  assert.equal(
    validateTrip({ ...tripDraft, status: 'completed', currentStopIndex: 3 }).valid,
    true
  );
}

// 5. Verify Seed Bundle integrity
assert.equal(
  validateSeedBundle({
    organizations: [],
    routes: [],
    stops: [],
    drivers: [],
    vehicles: [],
    trips: [],
    notifications: [],
    gpsRecords: {},
  }).valid,
  true
);

console.log('ALL_STAGE9_SECURITY_AND_INTEGRATION_CHECKS_PASSED');
