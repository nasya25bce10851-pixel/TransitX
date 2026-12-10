import { Router } from 'express';
import {
  authorizeAdminMutation,
  getAdminControlSummary,
  getAuthenticatedProfile,
  getDriverAssignment,
  publishDriverGpsUpdate,
  provisionStaffAccount,
} from '../controllers/protectedController.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/auth/me', requireAuth, getAuthenticatedProfile);
router.get('/driver/assignment', requireAuth, requireRole(['driver', 'admin']), getDriverAssignment);
router.post('/driver/gps', requireAuth, requireRole(['driver', 'admin']), publishDriverGpsUpdate);
router.get('/admin/overview', requireAuth, requireRole(['admin']), getAdminControlSummary);
router.post('/admin/authorize-mutation', requireAuth, requireRole(['admin']), authorizeAdminMutation);
router.post('/admin/users', requireAuth, requireRole(['admin']), provisionStaffAccount);

export default router;
