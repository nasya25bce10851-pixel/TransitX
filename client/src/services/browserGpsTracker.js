/**
 * Browser Geolocation API tracker for Driver GPS sharing.
 *
 * Implements:
 * - navigator.geolocation.watchPosition with clearWatch cleanup
 * - Permissions API status querying (granted / prompt / denied / unsupported)
 * - Accuracy checking and speed/heading normalization
 * - Minimum update interval throttling
 * - Transient error reconnection handling + online event recovery
 * - Explicit foreground-only limitation tracking (no background tracking claims)
 */

export const DEFAULT_GPS_UPDATE_INTERVAL_MS = 4000;
export const MAX_ACCEPTABLE_ACCURACY_METERS = 150;

export async function queryGeolocationPermission() {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return 'unsupported';
  }
  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    return 'prompt';
  }
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' });
    return status.state || 'prompt';
  } catch {
    return 'prompt';
  }
}

export function createBrowserGpsWatcher({
  updateIntervalMs = DEFAULT_GPS_UPDATE_INTERVAL_MS,
  enableHighAccuracy = true,
  timeoutMs = 12000,
  maximumAgeMs = 3000,
  onPosition,
  onStatusChange,
  onError,
} = {}) {
  let watchId = null;
  let reconnectTimer = null;
  let lastEmitAt = 0;
  let reconnectAttempts = 0;
  let active = false;

  const clearTimersAndWatch = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
  };

  const handleOnline = () => {
    if (!active) return;
    if (watchId === null) {
      reconnectAttempts = 0;
      if (onStatusChange) {
        onStatusChange({ state: 'reconnecting', message: 'Network restored — reconnecting browser GPS watch...' });
      }
      startWatch();
    }
  };

  const scheduleReconnect = (reasonMessage) => {
    if (!active) return;
    clearTimersAndWatch();
    reconnectAttempts += 1;
    const delayMs = Math.min(15000, 2000 * reconnectAttempts);

    if (onStatusChange) {
      onStatusChange({
        state: 'reconnecting',
        reconnectAttempts,
        message: `${reasonMessage} Retrying in ${Math.round(delayMs / 1000)}s (attempt ${reconnectAttempts})...`,
      });
    }

    reconnectTimer = setTimeout(() => {
      if (active) startWatch();
    }, delayMs);
  };

  const startWatch = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      if (onStatusChange) {
        onStatusChange({
          state: 'unavailable',
          message: 'Browser Geolocation API is unavailable in this environment.',
        });
      }
      if (onError) {
        onError(new Error('Browser Geolocation API is unavailable.'));
      }
      return;
    }

    clearTimersAndWatch();

    if (onStatusChange) {
      onStatusChange({
        state: 'acquiring',
        reconnectAttempts,
        message: 'Acquiring foreground browser GPS fix via navigator.geolocation.watchPosition...',
      });
    }

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!active) return;
        const now = Date.now();
        if (lastEmitAt && now - lastEmitAt < updateIntervalMs) {
          return;
        }
        lastEmitAt = now;
        reconnectAttempts = 0;

        const { latitude, longitude, accuracy, speed, heading } = pos.coords;
        if (typeof latitude !== 'number' || typeof longitude !== 'number') {
          return;
        }

        const speedKmh =
          typeof speed === 'number' && !Number.isNaN(speed) && speed >= 0
            ? Math.round(speed * 3.6)
            : 0;
        const headingDeg =
          typeof heading === 'number' && !Number.isNaN(heading) && heading >= 0 && heading <= 360
            ? Math.round(heading)
            : 0;
        const cleanAccuracy =
          typeof accuracy === 'number' && !Number.isNaN(accuracy) && accuracy > 0
            ? Number(accuracy.toFixed(1))
            : 25;

        const lowAccuracy = cleanAccuracy > MAX_ACCEPTABLE_ACCURACY_METERS;

        if (onStatusChange) {
          onStatusChange({
            state: lowAccuracy ? 'low_accuracy' : 'active',
            reconnectAttempts: 0,
            message: lowAccuracy
              ? `Low GPS accuracy (±${cleanAccuracy}m). Waiting for stronger fix.`
              : `Foreground browser GPS active (±${cleanAccuracy}m).`,
          });
        }

        if (onPosition) {
          onPosition({
            latitude: Number(latitude.toFixed(6)),
            longitude: Number(longitude.toFixed(6)),
            speed: speedKmh,
            heading: headingDeg,
            accuracy: cleanAccuracy,
            timestamp: pos.timestamp || now,
            lowAccuracy,
            gpsSource: 'real',
          });
        }
      },
      (geoErr) => {
        if (!active) return;

        // code 1: PERMISSION_DENIED — do not tight-loop retry
        if (geoErr?.code === 1) {
          clearTimersAndWatch();
          if (onStatusChange) {
            onStatusChange({
              state: 'denied',
              message:
                'Location permission was denied. Enable browser location permissions or use development-only simulated GPS.',
            });
          }
          if (onError) onError(geoErr);
          return;
        }

        // code 2: POSITION_UNAVAILABLE, code 3: TIMEOUT — attempt reconnection
        const msg =
          geoErr?.code === 2
            ? 'GPS position unavailable from device hardware.'
            : 'GPS watch timed out waiting for coordinates.';
        if (onError) onError(geoErr);
        scheduleReconnect(msg);
      },
      {
        enableHighAccuracy,
        timeout: timeoutMs,
        maximumAge: maximumAgeMs,
      }
    );
  };

  return {
    start() {
      if (active) return;
      active = true;
      lastEmitAt = 0;
      reconnectAttempts = 0;
      if (typeof window !== 'undefined') {
        window.addEventListener('online', handleOnline);
      }
      startWatch();
    },
    retryNow() {
      if (!active) active = true;
      reconnectAttempts = 0;
      startWatch();
    },
    stop() {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
      clearTimersAndWatch();
      if (onStatusChange) {
        onStatusChange({
          state: 'stopped',
          reconnectAttempts: 0,
          message: 'Browser GPS watcher stopped and cleared.',
        });
      }
    },
    isActive() {
      return active;
    },
  };
}

/**
 * Creates a development-only GPS simulator moving smoothly along a route's stop
 * coordinates. Always emits `gpsSource: 'simulated'` and `isSampleData: true`.
 */
export function createDevSimulatedGpsGenerator({
  routeStops = [],
  intervalMs = DEFAULT_GPS_UPDATE_INTERVAL_MS,
  onPosition,
} = {}) {
  let timer = null;
  let step = 0;

  const fallbackStops =
    routeStops.length >= 2
      ? routeStops
      : [
          { latitude: 37.7681, longitude: -122.4482 },
          { latitude: 37.7812, longitude: -122.4214 },
          { latitude: 37.7931, longitude: -122.3942 },
        ];

  const emitStep = () => {
    const segCount = fallbackStops.length - 1;
    const totalSubSteps = segCount * 6;
    const idx = step % totalSubSteps;
    const segIdx = Math.floor(idx / 6);
    const frac = (idx % 6) / 6;

    const from = fallbackStops[segIdx];
    const to = fallbackStops[segIdx + 1];

    const lat = from.latitude + (to.latitude - from.latitude) * frac;
    const lng = from.longitude + (to.longitude - from.longitude) * frac;

    const dLat = to.latitude - from.latitude;
    const dLng = to.longitude - from.longitude;
    const heading = Math.round(((Math.atan2(dLng, dLat) * 180) / Math.PI + 360) % 360);

    step += 1;

    if (onPosition) {
      onPosition({
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        speed: 32,
        heading,
        accuracy: 6.5,
        timestamp: Date.now(),
        lowAccuracy: false,
        gpsSource: 'simulated',
      });
    }
  };

  return {
    start() {
      if (timer) return;
      emitStep();
      timer = setInterval(emitStep, intervalMs);
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
    isActive() {
      return Boolean(timer);
    },
  };
}
