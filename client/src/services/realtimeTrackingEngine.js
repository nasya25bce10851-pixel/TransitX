import { equalTo, get, onValue, orderByChild, query, ref } from 'firebase/database';
import { auth, isRtdbConfigured, rtdb } from '../config/firebase';
import { createRealtimeTrackingEngine } from '../utils/realtimeEngineCore';

const GPS_LIVE_PATH = 'gps_live';
const BROADCAST_CHANNEL_NAME = 'transitx-gps-live-sync';
const BOOTSTRAPPED_ADMIN_EMAIL = 'thakur.nasya@gmail.com';

function buildGpsReadTarget() {
  const user = auth?.currentUser;
  const isVerifiedAdmin =
    Boolean(user?.emailVerified) &&
    user?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  if (isVerifiedAdmin) {
    return ref(rtdb, GPS_LIVE_PATH);
  }
  return query(ref(rtdb, GPS_LIVE_PATH), orderByChild('visibility'), equalTo('public'));
}

let broadcastChannel = null;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
  } catch {
    broadcastChannel = null;
  }
}

export const realtimeTrackingEngine = createRealtimeTrackingEngine({
  isConfigured: () => isRtdbConfigured() && Boolean(rtdb),

  fetchOnce: async () => {
    if (!isRtdbConfigured() || !rtdb) return {};
    const snap = await get(buildGpsReadTarget());
    return snap.exists() ? snap.val() : {};
  },

  broadcastBatch: (records) => {
    if (broadcastChannel) {
      try {
        broadcastChannel.postMessage({ type: 'gps_batch', records });
      } catch {
        // Ignore broadcast error
      }
    }
  },

  connect: ({ onRecords, onConnectionChange, onError }) => {
    const cleanups = [];

    if (isRtdbConfigured() && rtdb) {
      const gpsTarget = buildGpsReadTarget();
      const unsubGps = onValue(
        gpsTarget,
        (snapshot) => {
          onRecords(snapshot.exists() ? snapshot.val() : {});
        },
        (err) => {
          if (onError) onError(err);
        }
      );
      cleanups.push(unsubGps);

      const connectedRef = ref(rtdb, '.info/connected');
      const unsubConn = onValue(connectedRef, (snap) => {
        onConnectionChange(Boolean(snap.val()));
      });
      cleanups.push(unsubConn);
    }

    if (typeof window !== 'undefined') {
      const handleOnline = () => onConnectionChange(true);
      const handleOffline = () => onConnectionChange(false);
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      cleanups.push(() => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      });
    }

    return () => {
      cleanups.forEach((fn) => {
        try {
          fn();
        } catch {
          // Ignore detach cleanup error
        }
      });
    };
  },
});

if (broadcastChannel) {
  broadcastChannel.addEventListener('message', (event) => {
    if (event?.data?.type === 'gps_batch' && event.data.records) {
      realtimeTrackingEngine.publishTelemetryBatch(event.data.records, {
        broadcast: false,
      });
    }
  });
}

export default realtimeTrackingEngine;
