/**
 * Stage 7 & 8 Operational Incident Alert Engine & Analytics
 *
 * Evaluates telemetry across 5 anomaly categories with false-alert filtering:
 * 1. route_deviation   - Accuracy-adjusted distance > threshold with consecutive strike damping
 * 2. inactive_vehicle  - Maintenance hold or stalled active-trip unit
 * 3. gps_lost          - Real/active GPS stale past temporary signal-loss grace window
 * 4. unusual_stoppage  - Active in-service trip stalled (<= 2 km/h) or delayed
 * 5. speed_exceeded    - Valid-accuracy (<= 150m) vehicle speed > corridor threshold
 *
 * Deduplicates ongoing incidents deterministically by key: `${type}:${vehicleId}`
 * so repeated polling cycles update occurrence counts rather than creating duplicates.
 */

import { haversineDistanceKm } from './etaCalculator.js';

export const SPEED_LIMIT_KMH = 65;
export const ROUTE_DEVIATION_KM = 0.8;
export const TEMP_SIGNAL_LOSS_GRACE_MS = 30000;
export const STALE_GPS_MS = 120000;
export const MAX_RELIABLE_ACCURACY_M = 150;

export const ALERT_TYPE_META = {
  route_deviation: { label: 'Route Deviation', defaultSeverity: 'critical' },
  inactive_vehicle: { label: 'Inactive Vehicle', defaultSeverity: 'warning' },
  gps_lost: { label: 'GPS Lost', defaultSeverity: 'critical' },
  unusual_stoppage: { label: 'Unusual Stoppage', defaultSeverity: 'warning' },
  speed_exceeded: { label: 'Speed Threshold Exceeded', defaultSeverity: 'critical' },
};

/**
 * Classifies GPS signal freshness & reliability without treating short drops as outages.
 */
export function evaluateVehicleSignalHealth(gps, nowMs = Date.now()) {
  if (!gps || typeof gps.latitude !== 'number' || typeof gps.longitude !== 'number') {
    return { status: 'unavailable', label: 'GPS Unavailable', ageSec: null, reliableAccuracy: false };
  }

  const ts = typeof gps.timestamp === 'number' ? gps.timestamp : nowMs;
  const ageMs = Math.max(0, nowMs - ts);
  const ageSec = Math.round(ageMs / 1000);
  const reliableAccuracy = typeof gps.accuracy !== 'number' || gps.accuracy <= MAX_RELIABLE_ACCURACY_M;

  if (gps.gpsSource === 'real' && ageMs > STALE_GPS_MS) {
    return { status: 'lost', label: 'GPS Signal Lost', ageSec, reliableAccuracy };
  }
  if (gps.gpsSource === 'real' && ageMs > TEMP_SIGNAL_LOSS_GRACE_MS) {
    return { status: 'grace_window', label: 'Weak Signal (Grace Window)', ageSec, reliableAccuracy };
  }
  if (!reliableAccuracy) {
    return { status: 'low_accuracy', label: `Low Accuracy (±${Math.round(gps.accuracy)}m)`, ageSec, reliableAccuracy: false };
  }

  return {
    status: gps.gpsSource === 'real' ? 'live' : 'simulated',
    label: gps.gpsSource === 'real' ? 'Live GPS Connected' : 'Simulated Telemetry',
    ageSec,
    reliableAccuracy: true,
  };
}

export function formatLastSeen(timestamp, nowMs = Date.now()) {
  if (typeof timestamp !== 'number' || Number.isNaN(timestamp)) return 'Never';
  const diffSec = Math.max(0, Math.round((nowMs - timestamp) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return new Date(timestamp).toLocaleTimeString();
}

/**
 * Computes minimum great-circle distance (km) from a point to a polyline of stops.
 */
export function minDistanceToRouteKm(lat, lng, routeStops = []) {
  if (typeof lat !== 'number' || typeof lng !== 'number' || routeStops.length === 0) {
    return null;
  }

  let best = Infinity;
  for (let i = 0; i < routeStops.length; i += 1) {
    const s = routeStops[i];
    const dStop = haversineDistanceKm(lat, lng, s.latitude, s.longitude);
    if (dStop !== null && dStop < best) best = dStop;

    if (i < routeStops.length - 1) {
      const next = routeStops[i + 1];
      for (const t of [0.25, 0.5, 0.75]) {
        const pLat = s.latitude + (next.latitude - s.latitude) * t;
        const pLng = s.longitude + (next.longitude - s.longitude) * t;
        const dSeg = haversineDistanceKm(lat, lng, pLat, pLng);
        if (dSeg !== null && dSeg < best) best = dSeg;
      }
    }
  }

  return best === Infinity ? null : Number(best.toFixed(2));
}

/**
 * Evaluates raw incident candidates from current fleet state while suppressing false alerts
 * from GPS inaccuracy (>150m) and brief signal blips (grace window).
 */
export function evaluateFleetAnomalies({
  vehicles = [],
  routesById = {},
  stopsById = {},
  tripsByVehicleId = {},
  gpsByVehicleId = {},
  nowMs = Date.now(),
  minDeviationConsecutive = 1,
  previousDeviationStrikes = null,
}) {
  const candidates = [];

  for (const v of vehicles) {
    const route = routesById[v.assignedRouteId] || null;
    const routeStops = route
      ? (route.stopIds || []).map((sid) => stopsById[sid]).filter(Boolean)
      : [];
    const trip = tripsByVehicleId[v.id] || null;
    const gps = gpsByVehicleId[v.id] || null;
    const isActiveUnit = v.operationalStatus === 'in_service' || v.operationalStatus === 'delayed';

    // 1. Inactive Vehicle (maintenance hold or active trip assigned to non-operational vehicle)
    if (v.operationalStatus === 'maintenance' || (trip?.status === 'in_progress' && !isActiveUnit)) {
      candidates.push({
        key: `inactive_vehicle:${v.id}`,
        type: 'inactive_vehicle',
        severity: v.operationalStatus === 'maintenance' ? 'critical' : 'warning',
        vehicleId: v.id,
        routeId: v.assignedRouteId,
        visibility: v.visibility,
        title: `${v.id} inactive (${v.operationalStatus})`,
        detail:
          v.operationalStatus === 'maintenance'
            ? `Unit ${v.registrationNumber} is on maintenance hold and unavailable for dispatch.`
            : `Active trip ${trip.id} linked to vehicle in ${v.operationalStatus} state.`,
        isSampleData: Boolean(v.isSampleData),
      });
    }

    // 2. GPS Lost (missing GPS on active unit, or real hardware past STALE_GPS_MS — ignores short grace window)
    const signal = evaluateVehicleSignalHealth(gps, nowMs);
    const isMissingActiveGps = isActiveUnit && !gps;
    const isRealStale = signal.status === 'lost';

    if (isMissingActiveGps || isRealStale) {
      candidates.push({
        key: `gps_lost:${v.id}`,
        type: 'gps_lost',
        severity: 'critical',
        vehicleId: v.id,
        routeId: v.assignedRouteId,
        visibility: v.visibility,
        title: `GPS signal lost on ${v.id}`,
        detail: !gps
          ? `Active unit ${v.registrationNumber} has no telemetry packet in /gps_live.`
          : `Last real GPS packet exceeded ${Math.round(STALE_GPS_MS / 1000)}s staleness window.`,
        isSampleData: Boolean(v.isSampleData),
      });
      continue;
    }

    if (!gps) continue;

    // 3. Speed Threshold Exceeded (suppressed when GPS accuracy is noisy > 150m to avoid spike false positives)
    if (
      signal.reliableAccuracy &&
      typeof gps.speed === 'number' &&
      gps.speed > SPEED_LIMIT_KMH
    ) {
      candidates.push({
        key: `speed_exceeded:${v.id}`,
        type: 'speed_exceeded',
        severity: 'critical',
        vehicleId: v.id,
        routeId: v.assignedRouteId,
        visibility: v.visibility,
        title: `Speed threshold exceeded on ${v.id} (${gps.speed} km/h)`,
        detail: `Verified accuracy (±${gps.accuracy || 10}m) speed ${gps.speed} km/h exceeds ${SPEED_LIMIT_KMH} km/h limit.`,
        isSampleData: Boolean(v.isSampleData || gps.isSampleData),
      });
    }

    // 4. Route Deviation (incorporates GPS accuracy margin + optional consecutive strike damping)
    if (isActiveUnit && routeStops.length >= 2) {
      const distKm = minDistanceToRouteKm(gps.latitude, gps.longitude, routeStops);
      const accuracyBufferKm = Math.min(0.5, ((gps.accuracy || 0) / 1000));
      const effectiveThreshold = Number((ROUTE_DEVIATION_KM + accuracyBufferKm).toFixed(2));
      const isOutside = distKm !== null && distKm > effectiveThreshold && signal.reliableAccuracy;

      if (previousDeviationStrikes) {
        const nextStrike = isOutside ? (previousDeviationStrikes.get(v.id) || 0) + 1 : 0;
        previousDeviationStrikes.set(v.id, nextStrike);
        if (isOutside && nextStrike >= minDeviationConsecutive) {
          candidates.push({
            key: `route_deviation:${v.id}`,
            type: 'route_deviation',
            severity: 'critical',
            vehicleId: v.id,
            routeId: v.assignedRouteId,
            visibility: v.visibility,
            title: `Route deviation detected on ${v.id} (+${distKm} km)`,
            detail: `Unit positioned ${distKm} km off ${route?.name || v.assignedRouteId} (threshold ${effectiveThreshold} km incl. GPS margin).`,
            isSampleData: Boolean(v.isSampleData || gps.isSampleData),
          });
        }
      } else if (isOutside) {
        candidates.push({
          key: `route_deviation:${v.id}`,
          type: 'route_deviation',
          severity: 'critical',
          vehicleId: v.id,
          routeId: v.assignedRouteId,
          visibility: v.visibility,
          title: `Route deviation detected on ${v.id} (+${distKm} km)`,
          detail: `Unit positioned ${distKm} km off ${route?.name || v.assignedRouteId} (threshold ${effectiveThreshold} km incl. GPS margin).`,
          isSampleData: Boolean(v.isSampleData || gps.isSampleData),
        });
      }
    }

    // 5. Unusual Stoppage (only for active in-service/delayed units; depot charging/standby ignored)
    if (isActiveUnit && ((typeof gps.speed === 'number' && gps.speed <= 2) || (trip?.delayMinutes || 0) >= 3)) {
      candidates.push({
        key: `unusual_stoppage:${v.id}`,
        type: 'unusual_stoppage',
        severity: 'warning',
        vehicleId: v.id,
        routeId: v.assignedRouteId,
        visibility: v.visibility,
        title:
          gps.speed <= 2
            ? `Unusual stoppage on ${v.id} (0–2 km/h)`
            : `Schedule delay stoppage on ${v.id} (+${trip.delayMinutes}m)`,
        detail:
          gps.speed <= 2
            ? `In-service unit ${v.id} reporting stationary speed (${gps.speed} km/h) along ${route?.code || v.assignedRouteId}.`
            : `Trip ${trip.id} running +${trip.delayMinutes} minutes behind corridor schedule.`,
        isSampleData: Boolean(v.isSampleData || gps.isSampleData),
      });
    }
  }

  return candidates;
}

/**
 * Merges newly evaluated anomalies with the current alert map, strictly
 * preventing duplicate alert records for ongoing incidents keyed by `${type}:${vehicleId}`.
 */
export function reconcileAlertsWithoutDuplicates(existingAlerts = [], candidates = [], nowIso = new Date().toISOString()) {
  const existingByKey = new Map();
  for (const alert of existingAlerts) {
    existingByKey.set(alert.key, alert);
  }

  const candidateKeys = new Set();
  const nextList = [];

  for (const cand of candidates) {
    candidateKeys.add(cand.key);
    const prev = existingByKey.get(cand.key);
    if (prev) {
      nextList.push({
        ...prev,
        severity: cand.severity,
        title: cand.title,
        detail: cand.detail,
        lastDetectedAt: nowIso,
        occurrences: (prev.occurrences || 1) + 1,
        active: true,
      });
    } else {
      nextList.push({
        ...cand,
        id: `ALT-${cand.type.toUpperCase()}-${cand.vehicleId}`,
        firstDetectedAt: nowIso,
        lastDetectedAt: nowIso,
        occurrences: 1,
        acknowledged: false,
        active: true,
      });
    }
  }

  for (const prev of existingAlerts) {
    if (!candidateKeys.has(prev.key) && prev.acknowledged) {
      nextList.push({
        ...prev,
        active: false,
      });
    }
  }

  const rank = { critical: 0, warning: 1, info: 2 };
  nextList.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    if ((rank[a.severity] ?? 9) !== (rank[b.severity] ?? 9)) {
      return (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9);
    }
    return a.id.localeCompare(b.id);
  });

  return nextList;
}

/**
 * Computes real-time operational analytics from live fleet telemetry, trips, and alerts.
 */
export function computeFleetOperationalAnalytics({
  vehicles = [],
  gpsByVehicleId = {},
  trips = [],
  alerts = [],
  nowMs = Date.now(),
}) {
  let activeUnits = 0;
  let inactiveUnits = 0;
  let publicUnits = 0;
  let privateUnits = 0;
  let movingCount = 0;
  let stoppedCount = 0;
  let speedSum = 0;
  let speedSamples = 0;
  let liveGpsCount = 0;
  let simulatedGpsCount = 0;
  let staleOrLostCount = 0;

  for (const v of vehicles) {
    if (v.visibility === 'public') publicUnits += 1;
    else privateUnits += 1;

    const isActive = v.operationalStatus === 'in_service' || v.operationalStatus === 'delayed';
    if (isActive) activeUnits += 1;
    else inactiveUnits += 1;

    const gps = gpsByVehicleId[v.id];
    const health = evaluateVehicleSignalHealth(gps, nowMs);
    if (health.status === 'live') liveGpsCount += 1;
    else if (health.status === 'simulated') simulatedGpsCount += 1;
    else if (health.status === 'lost' || health.status === 'unavailable') staleOrLostCount += 1;

    if (gps && typeof gps.speed === 'number') {
      speedSum += gps.speed;
      speedSamples += 1;
      if (gps.speed > 2) movingCount += 1;
      else stoppedCount += 1;
    }
  }

  const activeAlerts = alerts.filter((a) => a.active);
  const delayedTripsCount = trips.filter((t) => t.status === 'delayed' || (t.delayMinutes || 0) >= 3).length;
  const onTimeTripsCount = trips.filter((t) => t.status === 'in_progress' && (t.delayMinutes || 0) < 3).length;

  return {
    totalUnits: vehicles.length,
    activeUnits,
    inactiveUnits,
    publicUnits,
    privateUnits,
    avgSpeedKmh: speedSamples > 0 ? Math.round(speedSum / speedSamples) : 0,
    movingCount,
    stoppedCount,
    liveGpsCount,
    simulatedGpsCount,
    staleOrLostCount,
    activeAlertsCount: activeAlerts.length,
    criticalAlertsCount: activeAlerts.filter((a) => a.severity === 'critical').length,
    onTimeTripsCount,
    delayedTripsCount,
  };
}
