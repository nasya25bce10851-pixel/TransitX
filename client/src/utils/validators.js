/**
 * Pre-write validation layer matching firebase-blueprint.json, firestore.rules,
 * and database.rules.json. Every Firestore or Realtime Database write must pass
 * validation before leaving the client.
 */

const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkId(value, label, errors, maxLen = 128) {
  if (typeof value !== 'string' || value.length < 1 || value.length > maxLen || !ID_PATTERN.test(value)) {
    errors.push(`${label} must be an alphanumeric/dash/underscore ID (1-${maxLen} chars).`);
  }
}

function checkStr(value, label, minLen, maxLen, errors) {
  if (typeof value !== 'string' || value.length < minLen || value.length > maxLen) {
    errors.push(`${label} must be a string (${minLen}-${maxLen} chars).`);
  }
}

function checkEnum(value, label, allowed, errors) {
  if (!allowed.includes(value)) {
    errors.push(`${label} must be one of: ${allowed.join(', ')}.`);
  }
}

function checkNum(value, label, min, max, errors, integerOnly = false) {
  if (typeof value !== 'number' || Number.isNaN(value) || value < min || value > max) {
    errors.push(`${label} must be a number between ${min} and ${max}.`);
    return;
  }
  if (integerOnly && !Number.isInteger(value)) {
    errors.push(`${label} must be an integer.`);
  }
}

export function validateOrganization(org) {
  const errors = [];
  if (!org || typeof org !== 'object') return { valid: false, errors: ['Organization must be an object.'] };
  checkId(org.id, 'organization.id', errors, 32);
  checkStr(org.code, 'organization.code', 2, 16, errors);
  checkStr(org.name, 'organization.name', 2, 100, errors);
  checkEnum(org.type, 'organization.type', ['public_authority', 'private_enterprise', 'commercial_fleet'], errors);
  checkEnum(org.visibilityScope, 'organization.visibilityScope', ['public', 'private'], errors);
  if (typeof org.contactEmail !== 'string' || !EMAIL_PATTERN.test(org.contactEmail) || org.contactEmail.length > 254) {
    errors.push('organization.contactEmail must be a valid email address.');
  }
  if (typeof org.active !== 'boolean') errors.push('organization.active must be boolean.');
  if (typeof org.isSampleData !== 'boolean') errors.push('organization.isSampleData must be boolean.');
  return { valid: errors.length === 0, errors };
}

export function validateRoute(route) {
  const errors = [];
  if (!route || typeof route !== 'object') return { valid: false, errors: ['Route must be an object.'] };
  checkId(route.id, 'route.id', errors, 32);
  checkStr(route.code, 'route.code', 1, 16, errors);
  checkStr(route.name, 'route.name', 2, 100, errors);
  checkId(route.organizationId, 'route.organizationId', errors, 32);
  checkEnum(route.visibility, 'route.visibility', ['public', 'private'], errors);
  checkEnum(route.mode, 'route.mode', ['Public Bus', 'Electric Bus', 'Corporate Shuttle', 'Commercial Van'], errors);
  checkStr(route.color, 'route.color', 4, 16, errors);
  checkNum(route.headwayMinutes, 'route.headwayMinutes', 1, 180, errors);
  if (!Array.isArray(route.stopIds) || route.stopIds.length > 30) {
    errors.push('route.stopIds must be an array of at most 30 stop IDs.');
  } else {
    route.stopIds.forEach((sid, idx) => checkId(sid, `route.stopIds[${idx}]`, errors, 32));
  }
  if (typeof route.active !== 'boolean') errors.push('route.active must be boolean.');
  if (typeof route.isSampleData !== 'boolean') errors.push('route.isSampleData must be boolean.');
  return { valid: errors.length === 0, errors };
}

export function validateStop(stop) {
  const errors = [];
  if (!stop || typeof stop !== 'object') return { valid: false, errors: ['Stop must be an object.'] };
  checkId(stop.id, 'stop.id', errors, 32);
  checkStr(stop.code, 'stop.code', 2, 16, errors);
  checkStr(stop.name, 'stop.name', 2, 100, errors);
  if (!Array.isArray(stop.routeIds) || stop.routeIds.length > 10) {
    errors.push('stop.routeIds must be an array of at most 10 route IDs.');
  } else {
    stop.routeIds.forEach((rid, idx) => checkId(rid, `stop.routeIds[${idx}]`, errors, 32));
  }
  checkNum(stop.latitude, 'stop.latitude', -90, 90, errors);
  checkNum(stop.longitude, 'stop.longitude', -180, 180, errors);
  checkStr(stop.zone, 'stop.zone', 1, 40, errors);
  checkEnum(stop.visibility, 'stop.visibility', ['public', 'private'], errors);
  if (typeof stop.accessible !== 'boolean') errors.push('stop.accessible must be boolean.');
  if (typeof stop.isSampleData !== 'boolean') errors.push('stop.isSampleData must be boolean.');
  return { valid: errors.length === 0, errors };
}

export function validateDriverRecord(driver) {
  const errors = [];
  if (!driver || typeof driver !== 'object') return { valid: false, errors: ['Driver must be an object.'] };
  checkId(driver.id, 'driver.id', errors, 32);
  checkStr(driver.employeeCode, 'driver.employeeCode', 2, 24, errors);
  checkStr(driver.displayName, 'driver.displayName', 2, 80, errors);
  checkStr(driver.licenseNumber, 'driver.licenseNumber', 4, 32, errors);
  checkStr(driver.linkedUserUid, 'driver.linkedUserUid', 0, 128, errors);
  checkId(driver.organizationId, 'driver.organizationId', errors, 32);
  checkStr(driver.assignedVehicleId, 'driver.assignedVehicleId', 0, 32, errors);
  checkStr(driver.assignedRouteId, 'driver.assignedRouteId', 0, 32, errors);
  checkStr(driver.shiftWindow, 'driver.shiftWindow', 3, 40, errors);
  checkEnum(driver.status, 'driver.status', ['available', 'on_duty', 'off_duty'], errors);
  if (typeof driver.isSampleData !== 'boolean') errors.push('driver.isSampleData must be boolean.');
  return { valid: errors.length === 0, errors };
}

export function validateVehicle(vehicle) {
  const errors = [];
  if (!vehicle || typeof vehicle !== 'object') return { valid: false, errors: ['Vehicle must be an object.'] };
  checkId(vehicle.id, 'vehicle.id', errors, 32);
  checkStr(vehicle.registrationNumber, 'vehicle.registrationNumber', 4, 24, errors);
  checkEnum(vehicle.vehicleType, 'vehicle.vehicleType', ['Public Bus', 'Electric Bus', 'Corporate Shuttle', 'Commercial Van'], errors);
  checkStr(vehicle.model, 'vehicle.model', 2, 80, errors);
  checkStr(vehicle.assignedDriverId, 'vehicle.assignedDriverId', 0, 128, errors);
  checkStr(vehicle.assignedRouteId, 'vehicle.assignedRouteId', 1, 32, errors);
  checkId(vehicle.organizationId, 'vehicle.organizationId', errors, 32);
  checkEnum(vehicle.operationalStatus, 'vehicle.operationalStatus', ['in_service', 'delayed', 'charging', 'maintenance', 'standby'], errors);
  checkEnum(vehicle.visibility, 'vehicle.visibility', ['public', 'private'], errors);
  checkNum(vehicle.capacity, 'vehicle.capacity', 1, 300, errors, true);
  checkNum(vehicle.batteryPct, 'vehicle.batteryPct', 0, 100, errors);
  if (typeof vehicle.isSampleData !== 'boolean') errors.push('vehicle.isSampleData must be boolean.');
  return { valid: errors.length === 0, errors };
}

export function validateTrip(trip) {
  const errors = [];
  if (!trip || typeof trip !== 'object') return { valid: false, errors: ['Trip must be an object.'] };
  checkId(trip.id, 'trip.id', errors, 32);
  checkId(trip.vehicleId, 'trip.vehicleId', errors, 32);
  checkId(trip.routeId, 'trip.routeId', errors, 32);
  checkStr(trip.driverId, 'trip.driverId', 2, 128, errors);
  checkId(trip.organizationId, 'trip.organizationId', errors, 32);
  checkEnum(trip.visibility, 'trip.visibility', ['public', 'private'], errors);
  checkEnum(trip.status, 'trip.status', ['scheduled', 'in_progress', 'completed', 'delayed'], errors);
  checkNum(trip.currentStopIndex, 'trip.currentStopIndex', 0, 100, errors, true);
  checkNum(trip.delayMinutes, 'trip.delayMinutes', 0, 180, errors);
  if (typeof trip.isSampleData !== 'boolean') errors.push('trip.isSampleData must be boolean.');
  return { valid: errors.length === 0, errors };
}

export function validateNotification(notification) {
  const errors = [];
  if (!notification || typeof notification !== 'object') return { valid: false, errors: ['Notification must be an object.'] };
  checkId(notification.id, 'notification.id', errors, 32);
  checkStr(notification.recipientUid, 'notification.recipientUid', 1, 128, errors);
  checkEnum(notification.targetRole, 'notification.targetRole', ['passenger', 'driver', 'admin'], errors);
  checkEnum(notification.severity, 'notification.severity', ['info', 'warning', 'critical'], errors);
  checkStr(notification.title, 'notification.title', 2, 120, errors);
  checkStr(notification.message, 'notification.message', 2, 400, errors);
  checkStr(notification.relatedVehicleId, 'notification.relatedVehicleId', 0, 32, errors);
  if (typeof notification.read !== 'boolean') errors.push('notification.read must be boolean.');
  if (typeof notification.isSampleData !== 'boolean') errors.push('notification.isSampleData must be boolean.');
  return { valid: errors.length === 0, errors };
}

export function validateGpsRecord(record, vehicleId = 'unknown') {
  const errors = [];
  if (!record || typeof record !== 'object') return { valid: false, errors: [`gps_live/${vehicleId} must be an object.`] };
  checkId(vehicleId, 'gps.vehicleId', errors, 32);
  checkNum(record.latitude, `gps[${vehicleId}].latitude`, -90, 90, errors);
  checkNum(record.longitude, `gps[${vehicleId}].longitude`, -180, 180, errors);
  checkNum(record.speed, `gps[${vehicleId}].speed`, 0, 200, errors);
  checkNum(record.heading, `gps[${vehicleId}].heading`, 0, 360, errors);
  if (typeof record.accuracy !== 'number' || Number.isNaN(record.accuracy) || record.accuracy <= 0 || record.accuracy > 5000) {
    errors.push(`gps[${vehicleId}].accuracy must be > 0 and <= 5000 meters.`);
  }
  if (typeof record.timestamp !== 'number' || Number.isNaN(record.timestamp) || record.timestamp <= 0) {
    errors.push(`gps[${vehicleId}].timestamp must be a positive epoch millisecond number.`);
  }
  checkStr(record.activeTripId, `gps[${vehicleId}].activeTripId`, 0, 32, errors);
  checkEnum(record.gpsSource, `gps[${vehicleId}].gpsSource`, ['real', 'simulated'], errors);
  checkEnum(record.visibility, `gps[${vehicleId}].visibility`, ['public', 'private'], errors);
  if (typeof record.isSampleData !== 'boolean') errors.push(`gps[${vehicleId}].isSampleData must be boolean.`);
  if (record.driverUid !== undefined) {
    checkStr(record.driverUid, `gps[${vehicleId}].driverUid`, 0, 128, errors);
  }
  return { valid: errors.length === 0, errors };
}

export function validateSeedBundle(bundle) {
  const errors = [];
  const orgIds = new Set();
  const routeIds = new Set();
  const stopIds = new Set();
  const driverIds = new Set();
  const vehicleIds = new Set();

  for (const org of bundle.organizations || []) {
    const res = validateOrganization(org);
    errors.push(...res.errors);
    if (orgIds.has(org.id)) errors.push(`Duplicate organization ID: ${org.id}`);
    orgIds.add(org.id);
  }

  for (const route of bundle.routes || []) {
    const res = validateRoute(route);
    errors.push(...res.errors);
    if (routeIds.has(route.id)) errors.push(`Duplicate route ID: ${route.id}`);
    if (!orgIds.has(route.organizationId)) {
      errors.push(`Route ${route.id} references unknown organizationId ${route.organizationId}.`);
    }
    routeIds.add(route.id);
  }

  for (const stop of bundle.stops || []) {
    const res = validateStop(stop);
    errors.push(...res.errors);
    if (stopIds.has(stop.id)) errors.push(`Duplicate stop ID: ${stop.id}`);
    for (const rid of stop.routeIds || []) {
      if (!routeIds.has(rid)) errors.push(`Stop ${stop.id} references unknown routeId ${rid}.`);
    }
    stopIds.add(stop.id);
  }

  for (const route of bundle.routes || []) {
    for (const sid of route.stopIds || []) {
      if (!stopIds.has(sid)) errors.push(`Route ${route.id} references unknown stopId ${sid}.`);
    }
  }

  for (const driver of bundle.drivers || []) {
    const res = validateDriverRecord(driver);
    errors.push(...res.errors);
    if (driverIds.has(driver.id)) errors.push(`Duplicate driver ID: ${driver.id}`);
    if (!orgIds.has(driver.organizationId)) {
      errors.push(`Driver ${driver.id} references unknown organizationId ${driver.organizationId}.`);
    }
    driverIds.add(driver.id);
  }

  for (const vehicle of bundle.vehicles || []) {
    const res = validateVehicle(vehicle);
    errors.push(...res.errors);
    if (vehicleIds.has(vehicle.id)) errors.push(`Duplicate vehicle ID: ${vehicle.id}`);
    if (!orgIds.has(vehicle.organizationId)) {
      errors.push(`Vehicle ${vehicle.id} references unknown organizationId ${vehicle.organizationId}.`);
    }
    if (!routeIds.has(vehicle.assignedRouteId)) {
      errors.push(`Vehicle ${vehicle.id} references unknown assignedRouteId ${vehicle.assignedRouteId}.`);
    }
    if (vehicle.assignedDriverId && !driverIds.has(vehicle.assignedDriverId)) {
      errors.push(`Vehicle ${vehicle.id} references unknown assignedDriverId ${vehicle.assignedDriverId}.`);
    }
    vehicleIds.add(vehicle.id);
  }

  for (const trip of bundle.trips || []) {
    const res = validateTrip(trip);
    errors.push(...res.errors);
    if (!vehicleIds.has(trip.vehicleId)) errors.push(`Trip ${trip.id} references unknown vehicleId ${trip.vehicleId}.`);
    if (!routeIds.has(trip.routeId)) errors.push(`Trip ${trip.id} references unknown routeId ${trip.routeId}.`);
    if (!orgIds.has(trip.organizationId)) errors.push(`Trip ${trip.id} references unknown organizationId ${trip.organizationId}.`);
  }

  for (const note of bundle.notifications || []) {
    const res = validateNotification(note);
    errors.push(...res.errors);
  }

  for (const [vid, packet] of Object.entries(bundle.gpsRecords || {})) {
    const res = validateGpsRecord(packet, vid);
    errors.push(...res.errors);
    if (!vehicleIds.has(vid)) errors.push(`GPS record ${vid} does not match any vehicle in bundle.`);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
