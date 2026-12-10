import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError, isRtdbConfigured } from '../config/firebase';
import {
  SEED_GPS_RECORDS,
  SEED_NOTIFICATIONS,
  SEED_ROUTES,
  SEED_STOPS,
  SEED_TRIPS,
  SEED_VEHICLES,
} from '../data/seedDataset';
import { calculateApproximateEta } from '../utils/etaCalculator';
import { evaluateVehicleSignalHealth, formatLastSeen } from '../utils/alertEngine';
import { subscribeToGpsLive } from './gpsRealtimeService';

const READ_STORAGE_KEY = 'transitx-read-notifications';

function getLocalReadIds() {
  try {
    const raw = localStorage.getItem(READ_STORAGE_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

export function saveLocalReadIds(idSet) {
  try {
    localStorage.setItem(READ_STORAGE_KEY, JSON.stringify([...idSet]));
  } catch {
    // Ignore storage quota errors
  }
}

function mapOperationalUiStatus(operationalStatus) {
  switch (operationalStatus) {
    case 'in_service':
      return { uiStatus: 'nominal', statusLabel: 'In Service' };
    case 'delayed':
      return { uiStatus: 'warning', statusLabel: 'Delayed' };
    case 'charging':
      return { uiStatus: 'charging', statusLabel: 'Charging' };
    case 'maintenance':
      return { uiStatus: 'critical', statusLabel: 'Maintenance' };
    default:
      return { uiStatus: 'offline', statusLabel: 'Standby' };
  }
}

/**
 * Fetches transit records (routes, stops, vehicles, trips, notifications) from
 * Firestore scoped cleanly to security rules (public visibility for passengers),
 * falling back cleanly to Stage 4 demonstration data if Firestore has not been seeded yet.
 */
export async function fetchPassengerTransitSnapshot({ role = 'passenger', userUid = null, includePrivate = false } = {}) {
  const canQueryAll = (role === 'admin' || role === 'driver') && includePrivate;

  const queryPublicOrAll = (colName) => {
    if (canQueryAll) {
      return query(collection(db, colName), limit(100));
    }
    return query(collection(db, colName), where('visibility', '==', 'public'), limit(100));
  };

  const notifQuery =
    role === 'admin'
      ? query(collection(db, 'notifications'), limit(50))
      : query(collection(db, 'notifications'), where('targetRole', '==', 'passenger'), limit(50));

  let routes = [];
  let stops = [];
  let vehicles = [];
  let trips = [];
  let notifications = [];
  let firestoreSeeded = false;
  let firestoreError = '';

  try {
    const [routesSnap, stopsSnap, vehiclesSnap, tripsSnap, notifSnap] = await Promise.all([
      getDocs(queryPublicOrAll('routes')),
      getDocs(queryPublicOrAll('stops')),
      getDocs(queryPublicOrAll('vehicles')),
      getDocs(queryPublicOrAll('trips')),
      getDocs(notifQuery),
    ]);

    const readRoutes = routesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const readStops = stopsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const readVehicles = vehiclesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const readTrips = tripsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const readNotifs = notifSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    if (readRoutes.length > 0 && readVehicles.length > 0) {
      firestoreSeeded = true;
      routes = readRoutes;
      stops = readStops;
      vehicles = readVehicles;
      trips = readTrips;
      notifications = readNotifs;
    }
  } catch (err) {
    firestoreError = err instanceof Error ? err.message : 'Unable to fetch Firestore data.';
    try {
      handleFirestoreError(err, OperationType.LIST, 'passenger_snapshot');
    } catch {
      // Logged for diagnostics; UI uses graceful state + fallback notice
    }
  }

  // Fallback cleanly to Stage 4 demonstration public dataset if Firestore is not seeded yet
  if (!firestoreSeeded) {
    routes = canQueryAll ? SEED_ROUTES : SEED_ROUTES.filter((r) => r.visibility === 'public');
    stops = canQueryAll ? SEED_STOPS : SEED_STOPS.filter((s) => s.visibility === 'public');
    vehicles = canQueryAll ? SEED_VEHICLES : SEED_VEHICLES.filter((v) => v.visibility === 'public');
    trips = canQueryAll ? SEED_TRIPS : SEED_TRIPS.filter((t) => t.visibility === 'public');
    notifications =
      role === 'admin'
        ? SEED_NOTIFICATIONS
        : SEED_NOTIFICATIONS.filter((n) => n.targetRole === 'passenger' || n.recipientUid === userUid);
  }

  const localReadIds = getLocalReadIds();
  const mergedNotifs = notifications.map((n) => ({
    ...n,
    read: Boolean(n.read || localReadIds.has(n.id)),
  }));

  return {
    firestoreSeeded,
    firestoreError,
    dataOrigin: firestoreSeeded ? 'firestore' : 'demonstration_fallback',
    routes: routes.sort((a, b) => a.code.localeCompare(b.code)),
    stops: stops.sort((a, b) => a.id.localeCompare(b.id)),
    vehicles: vehicles.sort((a, b) => a.id.localeCompare(b.id)),
    trips: trips.sort((a, b) => a.id.localeCompare(b.id)),
    notifications: mergedNotifs,
  };
}

/**
 * Merges Firestore vehicles, routes, stops, trips, and RTDB (or simulated fallback)
 * GPS packets into enriched passenger-ready view models with approximate next-stop ETA.
 */
export function buildEnrichedTransitState({
  snapshot,
  rtdbState = { configured: false, records: {} },
  forceGpsUnavailable = false,
}) {
  if (!snapshot) {
    return {
      routes: [],
      stops: [],
      stopsById: {},
      routesById: {},
      vehicles: [],
      trips: [],
      gpsStatusSummary: {
        rtdbConfigured: isRtdbConfigured(),
        hasRealGps: false,
        usingSimulatedFallback: true,
        gpsUnavailable: false,
      },
    };
  }

  const stopsById = Object.fromEntries(snapshot.stops.map((s) => [s.id, s]));

  const enrichedRoutes = snapshot.routes.map((route) => {
    const orderedStops = (route.stopIds || []).map((sid) => stopsById[sid]).filter(Boolean);
    const coordinates = orderedStops.map((s) => [s.latitude, s.longitude]);
    return {
      ...route,
      orderedStops,
      coordinates,
    };
  });

  const routesById = Object.fromEntries(enrichedRoutes.map((r) => [r.id, r]));
  const tripsByVehicleId = Object.fromEntries(snapshot.trips.map((t) => [t.vehicleId, t]));

  const rtdbConfigured = Boolean(rtdbState.configured);
  const rtdbRecords = rtdbState.records || {};
  let realGpsCount = 0;
  let simulatedGpsCount = 0;
  let missingGpsCount = 0;

  const enrichedVehicles = snapshot.vehicles.map((vehicle) => {
    const route = routesById[vehicle.assignedRouteId] || null;
    const trip = tripsByVehicleId[vehicle.id] || null;
    const { uiStatus, statusLabel } = mapOperationalUiStatus(vehicle.operationalStatus);

    let gps = null;
    let gpsStatus = 'unavailable';

    if (!forceGpsUnavailable) {
      if (rtdbConfigured && rtdbRecords[vehicle.id]) {
        gps = rtdbRecords[vehicle.id];
        gpsStatus = gps.gpsSource === 'real' ? 'real' : 'simulated';
      } else if (SEED_GPS_RECORDS[vehicle.id]) {
        gps = SEED_GPS_RECORDS[vehicle.id];
        gpsStatus = 'simulated';
      }
    }

    const signalHealth = evaluateVehicleSignalHealth(gps);
    if (gpsStatus === 'real') realGpsCount += 1;
    else if (gpsStatus === 'simulated') simulatedGpsCount += 1;
    else missingGpsCount += 1;

    const nextStopIdx = trip && typeof trip.currentStopIndex === 'number' ? trip.currentStopIndex : 0;
    const nextStopId = route?.stopIds?.[nextStopIdx] || route?.stopIds?.[0] || null;
    const nextStop = nextStopId ? stopsById[nextStopId] : null;

    const nextStopEta =
      gps && nextStop
        ? calculateApproximateEta({
            vehicleLat: gps.latitude,
            vehicleLng: gps.longitude,
            stopLat: nextStop.latitude,
            stopLng: nextStop.longitude,
            speedKmh: gps.speed,
          })
        : {
            available: false,
            status: 'gps_unavailable',
            distanceKm: null,
            etaMinutes: null,
            label: 'GPS unavailable',
          };

    return {
      ...vehicle,
      uiStatus,
      statusLabel,
      routeName: route?.name || vehicle.assignedRouteId,
      routeColor: route?.color || '#3B82F6',
      trip,
      gps,
      gpsStatus,
      signalHealth,
      lastSeenLabel: gps ? formatLastSeen(gps.timestamp) : 'Never',
      coords: gps ? [gps.latitude, gps.longitude] : null,
      nextStop,
      nextStopEta,
    };
  });

  return {
    routes: enrichedRoutes,
    stops: snapshot.stops,
    stopsById,
    routesById,
    vehicles: enrichedVehicles,
    trips: snapshot.trips,
    notifications: snapshot.notifications,
    journeyHistory: rtdbState.journeyHistory || {},
    gpsStatusSummary: {
      rtdbConfigured,
      connectionStatus: rtdbState.connectionStatus || (rtdbConfigured ? 'connected' : 'unconfigured'),
      subscriberCount: rtdbState.subscriberCount ?? 0,
      activeRtdbListeners: rtdbState.activeRtdbListeners ?? 0,
      lastSyncedAt: rtdbState.lastSyncedAt || null,
      hasRealGps: realGpsCount > 0,
      usingSimulatedFallback: !forceGpsUnavailable && realGpsCount === 0 && simulatedGpsCount > 0,
      gpsUnavailable: forceGpsUnavailable || missingGpsCount === enrichedVehicles.length,
      realGpsCount,
      simulatedGpsCount,
      missingGpsCount,
    },
  };
}

/**
 * Subscribe to RTDB live GPS updates if configured; emits fallback state if unavailable.
 */
export function subscribePassengerGps(onUpdate, onError) {
  return subscribeToGpsLive(onUpdate, onError);
}

/**
 * Marks a notification as read locally (for role broadcasts) and in Firestore
 * when owned by the signed-in user.
 */
export async function markNotificationRead(notification, currentUserUid) {
  const localIds = getLocalReadIds();
  localIds.add(notification.id);
  saveLocalReadIds(localIds);

  if (currentUserUid && notification.recipientUid === currentUserUid) {
    try {
      await updateDoc(doc(db, 'notifications', notification.id), {
        read: true,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notification.id}`);
    }
  }
}
