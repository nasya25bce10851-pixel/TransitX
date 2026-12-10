import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { ref as rtdbRef, set as rtdbSet } from 'firebase/database';
import {
  OperationType,
  db,
  handleFirestoreError,
  isRtdbConfigured,
  rtdb,
} from '../config/firebase';
import {
  SEED_DRIVERS,
  SEED_GPS_RECORDS,
  SEED_NOTIFICATIONS,
  SEED_ORGANIZATIONS,
  SEED_ROUTES,
  SEED_STOPS,
  SEED_TRIPS,
  SEED_VEHICLES,
} from '../data/seedDataset';
import {
  validateDriverRecord,
  validateRoute,
  validateStop,
  validateVehicle,
} from '../utils/validators';
import { verifyAdminServerAction } from './api';
import { fetchAllGpsRecords } from './gpsRealtimeService';

/**
 * Loads full Admin operational dataset from Firestore (all 8 collections)
 * plus Realtime Database GPS packets. Falls back cleanly to Stage 4 sample
 * preview if Firestore has not been seeded yet.
 */
export async function loadAdminControlRoomData() {
  const fetchCol = async (name) => {
    try {
      const snap = await getDocs(query(collection(db, name), limit(200)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, name);
      return [];
    }
  };

  const [
    organizations,
    routes,
    stops,
    drivers,
    vehicles,
    trips,
    notifications,
    users,
    rtdbResult,
  ] = await Promise.all([
    fetchCol('organizations'),
    fetchCol('routes'),
    fetchCol('stops'),
    fetchCol('drivers'),
    fetchCol('vehicles'),
    fetchCol('trips'),
    fetchCol('notifications'),
    fetchCol('users'),
    fetchAllGpsRecords().catch(() => ({ configured: false, records: {} })),
  ]);

  const firestoreSeeded = vehicles.length > 0 || routes.length > 0;

  return {
    firestoreSeeded,
    organizations: organizations.length > 0 ? organizations : SEED_ORGANIZATIONS,
    routes: (routes.length > 0 ? routes : SEED_ROUTES).sort((a, b) => a.id.localeCompare(b.id)),
    stops: (stops.length > 0 ? stops : SEED_STOPS).sort((a, b) => a.id.localeCompare(b.id)),
    drivers: (drivers.length > 0 ? drivers : SEED_DRIVERS).sort((a, b) => a.id.localeCompare(b.id)),
    vehicles: (vehicles.length > 0 ? vehicles : SEED_VEHICLES).sort((a, b) => a.id.localeCompare(b.id)),
    trips: (trips.length > 0 ? trips : SEED_TRIPS).sort((a, b) => a.id.localeCompare(b.id)),
    notifications: notifications.length > 0 ? notifications : SEED_NOTIFICATIONS,
    users,
    rtdbConfigured: rtdbResult.configured,
    gpsByVehicleId:
      rtdbResult.configured && Object.keys(rtdbResult.records || {}).length > 0
        ? rtdbResult.records
        : SEED_GPS_RECORDS,
  };
}

/**
 * Ensures an organization exists in Firestore before creating dependent records.
 */
async function ensureOrganizationExists(org) {
  if (!org?.id) return;
  try {
    await setDoc(
      doc(db, 'organizations', org.id),
      {
        ...org,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Organization may already exist
  }
}

// -----------------------------------------------------------------------------
// Vehicle CRUD (Admin Only — validated client, server, and Firestore rules)
// -----------------------------------------------------------------------------
export async function saveAdminVehicle({ idToken, vehicle, isNew, fallbackOrg }) {
  const clean = {
    id: vehicle.id.trim().toUpperCase(),
    registrationNumber: vehicle.registrationNumber.trim().toUpperCase(),
    vehicleType: vehicle.vehicleType,
    model: vehicle.model.trim(),
    assignedDriverId: (vehicle.assignedDriverId || '').trim(),
    assignedRouteId: vehicle.assignedRouteId.trim(),
    organizationId: vehicle.organizationId.trim(),
    operationalStatus: vehicle.operationalStatus,
    visibility: vehicle.visibility,
    capacity: Math.trunc(Number(vehicle.capacity)),
    batteryPct: Number(vehicle.batteryPct),
    isSampleData: Boolean(vehicle.isSampleData),
  };

  const validation = validateVehicle(clean);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  await verifyAdminServerAction(idToken, {
    action: isNew ? 'create_vehicle' : 'update_vehicle',
    resource: `vehicles/${clean.id}`,
  });

  if (fallbackOrg) {
    await ensureOrganizationExists(fallbackOrg);
  }

  try {
    await setDoc(doc(db, 'vehicles', clean.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `vehicles/${clean.id}`);
  }

  return clean;
}

export async function deleteAdminVehicle({ idToken, vehicleId }) {
  await verifyAdminServerAction(idToken, {
    action: 'delete_vehicle',
    resource: `vehicles/${vehicleId}`,
  });

  try {
    await deleteDoc(doc(db, 'vehicles', vehicleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `vehicles/${vehicleId}`);
  }
}

// -----------------------------------------------------------------------------
// Route & Stop CRUD (Admin Only)
// -----------------------------------------------------------------------------
export async function saveAdminRoute({ idToken, route, isNew, fallbackOrg }) {
  const clean = {
    id: route.id.trim().toUpperCase(),
    code: route.code.trim().toUpperCase(),
    name: route.name.trim(),
    organizationId: route.organizationId.trim(),
    visibility: route.visibility,
    mode: route.mode,
    color: route.color.trim(),
    headwayMinutes: Number(route.headwayMinutes),
    stopIds: Array.isArray(route.stopIds) ? route.stopIds : [],
    active: Boolean(route.active),
    isSampleData: Boolean(route.isSampleData),
  };

  const validation = validateRoute(clean);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  await verifyAdminServerAction(idToken, {
    action: isNew ? 'create_route' : 'update_route',
    resource: `routes/${clean.id}`,
  });

  if (fallbackOrg) {
    await ensureOrganizationExists(fallbackOrg);
  }

  try {
    await setDoc(doc(db, 'routes', clean.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `routes/${clean.id}`);
  }

  return clean;
}

export async function deleteAdminRoute({ idToken, routeId }) {
  await verifyAdminServerAction(idToken, {
    action: 'delete_route',
    resource: `routes/${routeId}`,
  });

  try {
    await deleteDoc(doc(db, 'routes', routeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `routes/${routeId}`);
  }
}

export async function saveAdminStop({ idToken, stop, isNew }) {
  const clean = {
    id: stop.id.trim().toUpperCase(),
    code: stop.code.trim().toUpperCase(),
    name: stop.name.trim(),
    routeIds: Array.isArray(stop.routeIds) ? stop.routeIds : [],
    latitude: Number(stop.latitude),
    longitude: Number(stop.longitude),
    zone: stop.zone.trim(),
    visibility: stop.visibility,
    accessible: Boolean(stop.accessible),
    isSampleData: Boolean(stop.isSampleData),
  };

  const validation = validateStop(clean);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  await verifyAdminServerAction(idToken, {
    action: isNew ? 'create_stop' : 'update_stop',
    resource: `stops/${clean.id}`,
  });

  try {
    await setDoc(doc(db, 'stops', clean.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `stops/${clean.id}`);
  }

  return clean;
}

// -----------------------------------------------------------------------------
// Driver Provisioning CRUD & Role Assignment Sync (Admin Only)
// -----------------------------------------------------------------------------
export async function saveAdminDriverRecord({ idToken, driver, isNew, fallbackOrg }) {
  const clean = {
    id: driver.id.trim().toUpperCase(),
    employeeCode: driver.employeeCode.trim().toUpperCase(),
    displayName: driver.displayName.trim(),
    licenseNumber: driver.licenseNumber.trim().toUpperCase(),
    linkedUserUid: (driver.linkedUserUid || '').trim(),
    organizationId: driver.organizationId.trim(),
    assignedVehicleId: (driver.assignedVehicleId || '').trim(),
    assignedRouteId: (driver.assignedRouteId || '').trim(),
    shiftWindow: driver.shiftWindow.trim(),
    status: driver.status,
    isSampleData: Boolean(driver.isSampleData),
  };

  const validation = validateDriverRecord(clean);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  await verifyAdminServerAction(idToken, {
    action: isNew ? 'create_driver' : 'update_driver',
    resource: `drivers/${clean.id}`,
  });

  if (fallbackOrg) {
    await ensureOrganizationExists(fallbackOrg);
  }

  try {
    await setDoc(doc(db, 'drivers', clean.id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `drivers/${clean.id}`);
  }

  // If linked to a Firebase Auth user account, keep /users/{uid} and RTDB in sync
  if (clean.linkedUserUid) {
    try {
      await updateDoc(doc(db, 'users', clean.linkedUserUid), {
        role: 'driver',
        assignedVehicleId: clean.assignedVehicleId,
        assignedRouteId: clean.assignedRouteId,
        organizationId: clean.organizationId,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Linked UID might not exist yet
    }

    if (isRtdbConfigured() && rtdb) {
      try {
        await rtdbSet(
          rtdbRef(rtdb, `driver_assignments/${clean.linkedUserUid}`),
          clean.assignedVehicleId || null
        );
      } catch {
        // Non-blocking
      }
    }
  }

  return clean;
}

export async function deleteAdminDriverRecord({ idToken, driverId }) {
  await verifyAdminServerAction(idToken, {
    action: 'delete_driver',
    resource: `drivers/${driverId}`,
  });

  try {
    await deleteDoc(doc(db, 'drivers', driverId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `drivers/${driverId}`);
  }
}

/**
 * Broadcasts or updates a deduplicated incident notification in Firestore /notifications.
 * Uses deterministic document ID (`ALT-${type}-${vehicleId}`) so ongoing incidents
 * update cleanly instead of creating duplicate Firestore records.
 */
export async function persistDeduplicatedAlertNotification(alert) {
  const docId = alert.id;
  try {
    await setDoc(
      doc(db, 'notifications', docId),
      {
        id: docId,
        recipientUid: 'broadcast-admin',
        targetRole: 'admin',
        severity: alert.severity === 'critical' ? 'critical' : alert.severity === 'warning' ? 'warning' : 'info',
        title: alert.title.slice(0, 120),
        message: alert.detail.slice(0, 400),
        relatedVehicleId: alert.vehicleId.slice(0, 32),
        read: Boolean(alert.acknowledged),
        isSampleData: Boolean(alert.isSampleData),
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `notifications/${docId}`);
  }
}
