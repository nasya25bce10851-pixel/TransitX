/**
 * Multi-Vehicle Real-Time Corridor Simulator (Stage 8)
 *
 * Advances >= 5 public & private fleet vehicles simultaneously along their assigned
 * route stop polylines, calculating bearing heading, speed, accuracy, and timestamps.
 * Feeds the singleton realtimeTrackingEngine (and optionally syncs to RTDB /gps_live).
 */

import { computeBearingDegrees } from '../utils/realtimeEngineCore.js';

export function createMultiVehicleSimulator({
  vehicles = [],
  routesById = {},
  stopsById = {},
  tripsByVehicleId = {},
  intervalMs = 2000,
  onTick,
} = {}) {
  let timerId = null;
  let running = false;
  let tickCount = 0;

  // Select eligible operational units (default: >= 5 across public + private fleets)
  const eligible = vehicles.filter(
    (v) =>
      v.operationalStatus !== 'maintenance' &&
      routesById[v.assignedRouteId]?.stopIds?.length >= 2
  );

  // Per-vehicle corridor progress state (segmentIndex + fraction t in [0,1))
  const progressState = new Map();
  eligible.forEach((v, idx) => {
    const stopCount = routesById[v.assignedRouteId].stopIds.length;
    progressState.set(v.id, {
      segIdx: idx % Math.max(1, stopCount - 1),
      t: (idx * 0.23) % 1,
      direction: 1,
      baseSpeedKmh: v.visibility === 'private' ? 34 + (idx % 4) * 3 : 24 + (idx % 5) * 4,
    });
  });

  const stepOnce = () => {
    tickCount += 1;
    const now = Date.now();
    const batch = {};

    for (const v of eligible) {
      const route = routesById[v.assignedRouteId];
      const stopCoords = (route?.stopIds || [])
        .map((sid) => stopsById[sid])
        .filter((s) => s && typeof s.latitude === 'number' && typeof s.longitude === 'number');

      if (stopCoords.length < 2) continue;

      const st = progressState.get(v.id);
      const stepDelta = v.operationalStatus === 'delayed' ? 0.08 : 0.14;
      st.t += stepDelta * st.direction;

      if (st.t >= 1) {
        if (st.segIdx < stopCoords.length - 2) {
          st.segIdx += 1;
          st.t = 0;
        } else {
          st.direction = -1;
          st.t = 0.95;
        }
      } else if (st.t <= 0) {
        if (st.segIdx > 0) {
          st.segIdx -= 1;
          st.t = 1;
        } else {
          st.direction = 1;
          st.t = 0.05;
        }
      }

      const fromStop = st.direction === 1 ? stopCoords[st.segIdx] : stopCoords[st.segIdx + 1];
      const toStop = st.direction === 1 ? stopCoords[st.segIdx + 1] : stopCoords[st.segIdx];
      const ratio = st.direction === 1 ? st.t : 1 - st.t;

      const latitude = Number(
        (fromStop.latitude + (toStop.latitude - fromStop.latitude) * ratio).toFixed(6)
      );
      const longitude = Number(
        (fromStop.longitude + (toStop.longitude - fromStop.longitude) * ratio).toFixed(6)
      );

      const heading = computeBearingDegrees(
        fromStop.latitude,
        fromStop.longitude,
        toStop.latitude,
        toStop.longitude
      );

      const speedJitter = Math.round(Math.sin(tickCount * 0.7 + v.id.length) * 4);
      const speed = Math.max(
        6,
        v.operationalStatus === 'delayed' ? 14 + speedJitter : st.baseSpeedKmh + speedJitter
      );

      const trip = tripsByVehicleId[v.id];

      batch[v.id] = {
        latitude,
        longitude,
        speed,
        heading,
        accuracy: 8 + (tickCount % 5),
        timestamp: now,
        activeTripId: trip?.id || '',
        gpsSource: 'simulated',
        visibility: v.visibility || 'public',
        isSampleData: true,
      };
    }

    if (onTick) {
      onTick(batch, tickCount);
    }

    return batch;
  };

  const start = () => {
    if (running) return;
    running = true;
    stepOnce();
    timerId = setInterval(stepOnce, intervalMs);
  };

  const stop = () => {
    running = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  };

  return {
    start,
    stop,
    stepOnce,
    isRunning: () => running,
    getVehicleIds: () => eligible.map((v) => v.id),
    getTickCount: () => tickCount,
  };
}
