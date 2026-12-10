import { createStaffAccount } from '../config/firebaseAdmin.js';
export function getAuthenticatedProfile(req, res) {
  res.status(200).json({
    status: 'ok',
    user: req.user,
    verifiedAt: new Date().toISOString(),
  });
}

export function getDriverAssignment(req, res) {
  res.status(200).json({
    status: 'ok',
    driverUid: req.user.uid,
    role: req.user.role,
    assignedVehicleId: req.user.assignedVehicleId || null,
    assignedRouteId: req.user.assignedRouteId || null,
    verifiedByServer: true,
    timestamp: new Date().toISOString(),
  });
}

export function publishDriverGpsUpdate(req, res) {
  const {
    vehicleId,
    latitude,
    longitude,
    speed = 0,
    heading = 0,
    accuracy = 10,
    activeTripId = '',
    gpsSource = 'real',
    visibility = 'public',
    isSampleData = false,
  } = req.body || {};

  if (typeof vehicleId !== 'string' || !/^[a-zA-Z0-9_-]{2,32}$/.test(vehicleId)) {
    return res.status(400).json({
      status: 'error',
      message: 'Valid vehicleId is required.',
    });
  }

  // Enforce assigned-vehicle-only GPS updates for drivers
  if (req.user.role !== 'admin') {
    if (!req.user.assignedVehicleId || req.user.assignedVehicleId !== vehicleId) {
      return res.status(403).json({
        status: 'error',
        message: 'Forbidden: drivers may only publish GPS updates for their assigned vehicle.',
        assignedVehicleId: req.user.assignedVehicleId || null,
      });
    }
  }

  if (
    typeof latitude !== 'number' ||
    Number.isNaN(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    typeof longitude !== 'number' ||
    Number.isNaN(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return res.status(400).json({
      status: 'error',
      message: 'Invalid latitude or longitude coordinates.',
    });
  }

  if (typeof speed !== 'number' || speed < 0 || speed > 200) {
    return res.status(400).json({ status: 'error', message: 'Speed must be 0..200 km/h.' });
  }
  if (typeof heading !== 'number' || heading < 0 || heading > 360) {
    return res.status(400).json({ status: 'error', message: 'Heading must be 0..360 deg.' });
  }
  if (typeof accuracy !== 'number' || accuracy <= 0 || accuracy > 5000) {
    return res.status(400).json({ status: 'error', message: 'Accuracy must be > 0 and <= 5000m.' });
  }
  if (gpsSource !== 'real' && gpsSource !== 'simulated') {
    return res.status(400).json({ status: 'error', message: 'gpsSource must be real or simulated.' });
  }

  return res.status(200).json({
    status: 'ok',
    authorized: true,
    driverUid: req.user.uid,
    vehicleId,
    packet: {
      latitude: Number(latitude.toFixed(6)),
      longitude: Number(longitude.toFixed(6)),
      speed: Math.round(speed),
      heading: Math.round(heading),
      accuracy: Number(accuracy.toFixed(1)),
      timestamp: Date.now(),
      activeTripId: typeof activeTripId === 'string' ? activeTripId.slice(0, 32) : '',
      gpsSource,
      visibility: visibility === 'private' ? 'private' : 'public',
      isSampleData: Boolean(isSampleData),
      driverUid: req.user.uid,
    },
  });
}

export function getAdminControlSummary(req, res) {
  res.status(200).json({
    status: 'ok',
    adminUid: req.user.uid,
    role: req.user.role,
    permittedOperations: [
      'manage_user_roles',
      'manage_vehicles',
      'manage_routes_and_stops',
      'provision_drivers',
      'acknowledge_dispatch_alerts',
    ],
    verifiedByServer: true,
    timestamp: new Date().toISOString(),
  });
}

export function authorizeAdminMutation(req, res) {
  const { action, resource } = req.body || {};
  if (typeof action !== 'string' || action.length < 2 || action.length > 64) {
    return res.status(400).json({
      status: 'error',
      message: 'Valid administrative action identifier is required.',
    });
  }
  if (typeof resource !== 'string' || resource.length < 2 || resource.length > 160) {
    return res.status(400).json({
      status: 'error',
      message: 'Valid target resource path is required.',
    });
  }

  return res.status(200).json({
    status: 'ok',
    authorized: true,
    adminUid: req.user.uid,
    role: req.user.role,
    action,
    resource,
    verifiedAt: new Date().toISOString(),
  });
}


export async function provisionStaffAccount(req, res, next) {
  try {
    const { email, displayName, role, assignedVehicleId = '', assignedRouteId = '' } = req.body || {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ status: 'error', message: 'Enter a valid email address.' });
    }
    if (typeof displayName !== 'string' || displayName.trim().length < 2 || displayName.trim().length > 80) {
      return res.status(400).json({ status: 'error', message: 'Name must be between 2 and 80 characters.' });
    }
    if (!['driver', 'admin'].includes(role)) {
      return res.status(400).json({ status: 'error', message: 'Role must be driver or admin.' });
    }
    if (role === 'driver' && (!assignedVehicleId || !assignedRouteId)) {
      return res.status(400).json({ status: 'error', message: 'Drivers need an assigned vehicle and route.' });
    }

    const account = await createStaffAccount({
      email, displayName, role, assignedVehicleId, assignedRouteId, createdBy: req.user.uid,
    });
    return res.status(201).json({ status: 'ok', account });
  } catch (error) {
    if (error?.code === 'auth/email-already-exists') {
      return res.status(409).json({ status: 'error', message: 'An account with this email already exists.' });
    }
    return next(error);
  }
}
