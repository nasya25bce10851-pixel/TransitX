/**
 * Approximate ETA calculation utilities using Haversine great-circle distance
 * and available vehicle speed. Never claims traffic-aware or guaranteed arrivals.
 */

const EARTH_RADIUS_KM = 6371;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  if (
    typeof lat1 !== 'number' ||
    typeof lon1 !== 'number' ||
    typeof lat2 !== 'number' ||
    typeof lon2 !== 'number'
  ) {
    return null;
  }

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

export const ETA_DISCLAIMER =
  'Approximate estimate from straight-line distance and available speed only — not traffic-aware or guaranteed.';

/**
 * Calculates approximate ETA in minutes between a vehicle position and target stop.
 */
export function calculateApproximateEta({
  vehicleLat,
  vehicleLng,
  stopLat,
  stopLng,
  speedKmh,
  fallbackSpeedKmh = 24,
}) {
  const distanceKm = haversineDistanceKm(vehicleLat, vehicleLng, stopLat, stopLng);
  if (distanceKm === null) {
    return {
      available: false,
      status: 'gps_unavailable',
      distanceKm: null,
      etaMinutes: null,
      speedUsedKmh: null,
      usedFallbackSpeed: false,
      label: 'ETA unavailable (no GPS)',
      disclaimer: ETA_DISCLAIMER,
    };
  }

  const hasLiveSpeed = typeof speedKmh === 'number' && speedKmh >= 4;
  const effectiveSpeed = hasLiveSpeed ? speedKmh : fallbackSpeedKmh;
  const rawMinutes = (distanceKm / effectiveSpeed) * 60;
  const etaMinutes = Math.max(1, Math.round(rawMinutes));

  return {
    available: true,
    status: hasLiveSpeed ? 'speed_estimate' : 'nominal_speed_estimate',
    distanceKm,
    etaMinutes,
    speedUsedKmh: Math.round(effectiveSpeed),
    usedFallbackSpeed: !hasLiveSpeed,
    label: `~${etaMinutes} min`,
    disclaimer: ETA_DISCLAIMER,
  };
}

/**
 * Builds ordered stops for a route along with approximate distance and ETA
 * relative to a vehicle's current position and trip stop index.
 */
export function getUpcomingStopsWithEta(vehicle, route, stopsById, trip = null) {
  if (!route || !Array.isArray(route.stopIds)) return [];

  const startIndex =
    trip && typeof trip.currentStopIndex === 'number' ? trip.currentStopIndex : 0;

  return route.stopIds
    .map((stopId, idx) => {
      const stop = stopsById[stopId];
      if (!stop) return null;

      const isPassed = idx < startIndex;
      const isNext = idx === startIndex;

      if (!vehicle?.gps || vehicle.gpsStatus === 'unavailable') {
        return {
          stop,
          stopIndex: idx,
          isPassed,
          isNext,
          eta: {
            available: false,
            status: 'gps_unavailable',
            distanceKm: null,
            etaMinutes: null,
            label: 'GPS unavailable',
            disclaimer: ETA_DISCLAIMER,
          },
        };
      }

      const eta = calculateApproximateEta({
        vehicleLat: vehicle.gps.latitude,
        vehicleLng: vehicle.gps.longitude,
        stopLat: stop.latitude,
        stopLng: stop.longitude,
        speedKmh: vehicle.gps.speed,
      });

      return {
        stop,
        stopIndex: idx,
        isPassed,
        isNext,
        eta,
      };
    })
    .filter(Boolean);
}
