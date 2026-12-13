import { Router } from 'express';
import { login, logout, me } from '../controllers/authController.js';
import {
  createSectionRecord,
  deleteSectionRecord,
  getAdminOverview,
  listSectionRecords,
  listSiteContent,
  updateSectionRecord,
  updateSiteContent,
} from '../controllers/adminController.js';
import { requireAdmin } from '../middleware/auth.js';
import { loginRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('Pragma', 'no-cache');
  next();
});

// Public auth endpoints (login rate-limited)
router.post('/login', loginRateLimiter, login);
router.post('/logout', logout);

// Protected admin routes
router.use(requireAdmin);
router.get('/me', me);
router.get('/overview', getAdminOverview);
router.get('/records/:section', listSectionRecords);
router.post('/records/:section', createSectionRecord);
router.put('/records/:section/:id', updateSectionRecord);
router.delete('/records/:section/:id', deleteSectionRecord);
router.get('/site-content', listSiteContent);
router.put('/site-content/:key', updateSiteContent);

export default router;
