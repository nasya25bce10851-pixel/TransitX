import { get, ref, set } from 'firebase/database';
import { isRtdbConfigured, rtdb } from '../config/firebase';
import { validateGpsRecord } from '../utils/validators';
import { realtimeTrackingEngine } from './realtimeTrackingEngine';

const GPS_LIVE_PATH = 'gps_live';

/**
 * Seed initial simulated GPS positions into Firebase Realtime Database (/gps_live/{vehicleId})
 * without duplicating or overwriting existing keys.
 */
export async function seedRealtimeGpsRecords(gpsRecords) {
  if (!isRtdbConfigured() || !rtdb) {
    return {
      configured: false,
      created: 0,
      skipped: 0,
      message:
        'Firebase Realtime Database URL is not configured yet. Firestore records were processed; set VITE_FIREBASE_DATABASE_URL after enabling Realtime Database in Firebase Console.',
    };
  }

  let created = 0;
  let skipped = 0;

  for (const [vehicleId, packet] of Object.entries(gpsRecords)) {
    const validation = validateGpsRecord(packet, vehicleId);
    if (!validation.valid) {
      throw new Error(`GPS validation failed for ${vehicleId}: ${validation.errors.join(' ')}`);
    }

    const nodeRef = ref(rtdb, `${GPS_LIVE_PATH}/${vehicleId}`);
    const existingSnap = await get(nodeRef);
    if (existingSnap.exists()) {
      skipped += 1;
      continue;
    }

    await set(nodeRef, packet);
    created += 1;
  }

  return {
    configured: true,
    created,
    skipped,
    message: `Realtime Database GPS sync complete (${created} created, ${skipped} skipped).`,
  };
}

/**
 * Fetch all live or simulated GPS records under /gps_live.
 */
export async function fetchAllGpsRecords() {
  if (!isRtdbConfigured() || !rtdb) {
    const snap = realtimeTrackingEngine.getSnapshot();
    return { configured: snap.configured, records: snap.records };
  }

  const snap = await get(ref(rtdb, GPS_LIVE_PATH));
  return {
    configured: true,
    records: snap.exists() ? snap.val() : {},
  };
}

/**
 * Write a validated GPS packet for a specific vehicleId to Realtime Database
 * and mirror it immediately to the singleton realtimeTrackingEngine.
 */
export async function writeGpsPacket(vehicleId, payload) {
  const normalized = {
    ...payload,
    timestamp: payload.timestamp || Date.now(),
  };

  const validation = validateGpsRecord(normalized, vehicleId);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  realtimeTrackingEngine.publishTelemetryBatch({ [vehicleId]: normalized });

  if (!isRtdbConfigured() || !rtdb) {
    throw new Error('Firebase Realtime Database is not configured.');
  }

  await set(ref(rtdb, `${GPS_LIVE_PATH}/${vehicleId}`), normalized);
  return normalized;
}

/**
 * Write a batch of validated simulated GPS packets to Firebase Realtime Database if configured,
 * and broadcast via the shared realtimeTrackingEngine so Passenger/Admin views stay synced.
 */
export async function publishTelemetryStreamBatch(batchByVehicleId, { writeToRtdb = false } = {}) {
  realtimeTrackingEngine.publishTelemetryBatch(batchByVehicleId);

  if (writeToRtdb && isRtdbConfigured() && rtdb) {
    await Promise.all(
      Object.entries(batchByVehicleId).map(async ([vehicleId, pkt]) => {
        const validation = validateGpsRecord(pkt, vehicleId);
        if (validation.valid) {
          await set(ref(rtdb, `${GPS_LIVE_PATH}/${vehicleId}`), pkt);
        }
      })
    );
  }
}

/**
 * Subscribe via the deduplicated reference-counted realtimeTrackingEngine.
 * Prevents duplicate RTDB listeners and guarantees cleanup on unmount.
 */
export function subscribeToGpsLive(onUpdate, onError) {
  try {
    return realtimeTrackingEngine.subscribe(onUpdate);
  } catch (err) {
    if (onError) onError(err);
    return () => {};
  }
}
