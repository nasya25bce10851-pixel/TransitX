import {
  fetchUserProfileWithCallerToken,
  verifyFirebaseToken,
} from '../config/firebaseAdmin.js';
import { logger } from '../utils/logger.js';

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required. Missing Bearer token.',
      });
    }

    const idToken = authHeader.slice(7).trim();
    if (!idToken) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required. Empty Bearer token.',
      });
    }

    const decoded = await verifyFirebaseToken(idToken);
    const userProfile = await fetchUserProfileWithCallerToken({
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified,
      idToken,
    });

    req.user = userProfile;
    return next();
  } catch (err) {
    logger.warn('Token verification failed', err?.message || err);
    return res.status(401).json({
      status: 'error',
      message: 'Invalid or expired authentication token.',
    });
  }
}

export function requireRole(allowedRoles = []) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required.',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        status: 'error',
        message: `Forbidden: requires ${allowedRoles.join(' or ')} privileges.`,
        currentRole: req.user.role,
      });
    }

    return next();
  };
}
