import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError, isRtdbConfigured } from '../config/firebase';
import { SEED_ROUTES, SEED_STOPS, SEED_VEHICLES } from '../data/seedDataset';
import { validateTrip } from '../utils/validators';
import { postDriverGps } from './api';
import { writeGpsPacket } from './gpsRealtimeService';
import { realtimeTrackingEngine } from './realtimeTrackingEngine';

/**
 * Loads the driver's assigned vehicle, route, ordered stops, and Firestore trip history.
 * Strictly scopes non-admin drivers to their assigned vehicle & driver UID.
 */
export async function loadDriverWorkspace({
  userUid,
  role,
  assignedVehicleId,
  assignedRouteId,
}) {
  const effectiveVehicleId =
    assignedVehicleId || (role === 'admin' ? 'BUS-101' : '');

  if (!effectiveVehicleId) {
    return {
      hasAssignment: false,
      firestoreVehicleExists: false,
      vehicle: null,
      route: null,
      stops: [],
      activeTrip: null,
      tripHistory: [],
    };
  }

  let vehicle = null;
  let firestoreVehicleExists = false;

  try {
    const vSnap = await getDoc(doc(db, 'vehicles', effectiveVehicleId));
    if (vSnap.exists()) {
      vehicle = { id: vSnap.id, ...vSnap.data() };
      firestoreVehicleExists = true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `vehicles/${effectiveVehicleId}`);
  }

  if (!vehicle) {
    vehicle =
      SEED_VEHICLES.find((v) => v.id === effectiveVehicleId) ||
      (role === 'admin' ? SEED_VEHICLES[0] : null);
  }

  const targetRouteId = assignedRouteId || vehicle?.assignedRouteId || '';
  let route = null;

  if (targetRouteId) {
    try {
      const rSnap = await getDoc(doc(db, 'routes', targetRouteId));
      if (rSnap.exists()) {
        route = { id: rSnap.id, ...rSnap.data() };
      }
    } catch {
      // Fallback to demonstration route metadata if unseeded
    }
    if (!route) {
      route = SEED_ROUTES.find((r) => r.id === targetRouteId) || SEED_ROUTES[0];
    }
  }

  let stops = [];
  if (route?.stopIds?.length) {
    try {
      const sSnap = await getDocs(
        query(collection(db, 'stops'), where('visibility', '==', route.visibility || 'public'), limit(40))
      );
      const stopMap = Object.fromEntries(sSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
      stops = route.stopIds.map((sid) => stopMap[sid]).filter(Boolean);
    } catch {
      // Fallback to demonstration stops
    }
    if (stops.length === 0) {
      const seedMap = Object.fromEntries(SEED_STOPS.map((s) => [s.id, s]));
      stops = route.stopIds.map((sid) => seedMap[sid]).filter(Boolean);
    }
  }

  // Load driver's own trips from Firestore
  let trips = [];
  if (userUid) {
    try {
      const tQuery =
        role === 'admin'
          ? query(collection(db, 'trips'), where('vehicleId', '==', effectiveVehicleId), limit(25))
          : query(collection(db, 'trips'), where('driverId', '==', userUid), limit(25));
      const tSnap = await getDocs(tQuery);
      trips = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'trips');
    }
  }

  const getMillis = (ts) => {
    if (!ts) return 0;
    if (typeof ts?.toMillis === 'function') return ts.toMillis();
    if (typeof ts === 'number') return ts;
    return 0;
  };

  trips.sort((a, b) => getMillis(b.startedAt) - getMillis(a.startedAt));

  const activeTrip =
    trips.find((t) => t.status === 'in_progress' || t.status === 'delayed') || null;
  const tripHistory = trips.filter((t) => t.id !== activeTrip?.id);

  return {
    hasAssignment: Boolean(vehicle),
    firestoreVehicleExists,
    vehicle,
    route,
    stops,
    activeTrip,
    tripHistory,
  };
}

/**
 * Starts a new trip in Firestore, associates the assigned vehicle, records start time,
 * and marks the vehicle in_service.
 */
export async function startDriverTrip({
  userUid,
  role,
  assignedVehicleId,
  vehicle,
  route,
  firestoreVehicleExists,
}) {
  if (!userUid || !vehicle || !route) {
    throw new Error('Cannot start trip without an assigned vehicle and route.');
  }

  if (role !== 'admin' && vehicle.id !== assignedVehicleId) {
    throw new Error('Drivers may only start trips for their assigned vehicle.');
  }

  if (!firestoreVehicleExists) {
    throw new Error(
      `Vehicle ${vehicle.id} is not yet stored in Firestore. Have an Admin run Database Seed first.`
    );
  }

  const tripId = `TRP-${Date.now()}`;
  const tripDraft = {
    id: tripId,
    vehicleId: vehicle.id,
    routeId: route.id,
    driverId: userUid,
    organizationId: vehicle.organizationId,
    visibility: vehicle.visibility || route.visibility || 'public',
    status: 'in_progress',
    currentStopIndex: 0,
    delayMinutes: 0,
    isSampleData: Boolean(vehicle.isSampleData),
  };

  const validation = validateTrip(tripDraft);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  try {
    await setDoc(doc(db, 'trips', tripId), {
      ...tripDraft,
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `trips/${tripId}`);
  }

  try {
    await updateDoc(doc(db, 'vehicles', vehicle.id), {
      operationalStatus: 'in_service',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vehicles/${vehicle.id}`);
  }

  return {
    ...tripDraft,
    startedAt: new Date().toISOString(),
  };
}

/**
 * Updates stop index or delay status on an active trip.
 */
export async function updateActiveTripProgress({
  tripId,
  currentStopIndex,
  delayMinutes,
  status,
  vehicleId,
  firestoreVehicleExists,
}) {
  try {
    await updateDoc(doc(db, 'trips', tripId), {
      currentStopIndex,
      delayMinutes,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `trips/${tripId}`);
  }

  if (firestoreVehicleExists && vehicleId) {
    try {
      await updateDoc(doc(db, 'vehicles', vehicleId), {
        operationalStatus: status === 'delayed' ? 'delayed' : 'in_service',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking status sync
    }
  }
}

/**
 * Ends an active trip, records completion timestamp (endedAt), marks trip completed,
 * and sets assigned vehicle back to standby.
 */
export async function endDriverTrip({ tripId, vehicleId, firestoreVehicleExists }) {
  try {
    await updateDoc(doc(db, 'trips', tripId), {
      status: 'completed',
      endedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `trips/${tripId}`);
  }

  if (firestoreVehicleExists && vehicleId) {
    try {
      await updateDoc(doc(db, 'vehicles', vehicleId), {
        operationalStatus: 'standby',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `vehicles/${vehicleId}`);
    }
  }
}

/**
 * Publishes an authorized driver GPS location update:
 * 1) Verifies assigned-vehicle permission on client.
 * 2) Authorizes & validates payload via Express POST /api/driver/gps.
 * 3) Writes packet to Firebase Realtime Database /gps_live/{vehicleId} if configured.
 */
export async function publishAuthorizedGpsUpdate({
  idToken,
  userUid,
  role,
  assignedVehicleId,
  vehicle,
  activeTripId = '',
  position,
}) {
  if (!vehicle?.id) {
    throw new Error('No assigned vehicle selected.');
  }
  if (role !== 'admin' && vehicle.id !== assignedVehicleId) {
    throw new Error('Unauthorized: cannot publish GPS for an unassigned vehicle.');
  }

  const isSimulated = position.gpsSource === 'simulated';
  const payload = {
    vehicleId: vehicle.id,
    latitude: position.latitude,
    longitude: position.longitude,
    speed: position.speed,
    heading: position.heading,
    accuracy: position.accuracy,
    activeTripId: activeTripId || '',
    gpsSource: isSimulated ? 'simulated' : 'real',
    visibility: vehicle.visibility || 'public',
    isSampleData: isSimulated,
  };

  // Server-side authorization & validation
  const serverRes = await postDriverGps(idToken, payload);

  // Immediately push authorized packet to the shared real-time bus (cross-tab + live maps)
  realtimeTrackingEngine.publishTelemetryBatch({
    [vehicle.id]: {
      ...serverRes.packet,
      driverUid: userUid,
    },
  });

  let rtdbWritten = false;
  let rtdbNote = '';
  if (isRtdbConfigured()) {
    try {
      await writeGpsPacket(vehicle.id, {
        ...serverRes.packet,
        driverUid: userUid,
      });
      rtdbWritten = true;
      rtdbNote = 'Synced to Firebase Realtime Database & live fleet maps.';
    } catch (err) {
      rtdbNote =
        err instanceof Error
          ? `RTDB sync deferred: ${err.message}`
          : 'RTDB sync deferred.';
    }
  } else {
    rtdbNote =
      'Authorized via Express /api/driver/gps & synced to live browser telemetry bus.';
  }

  return {
    packet: serverRes.packet,
    rtdbWritten,
    rtdbNote,
  };
}
