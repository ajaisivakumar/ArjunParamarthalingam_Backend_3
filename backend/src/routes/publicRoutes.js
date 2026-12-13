import { Router } from 'express';
import {
  getAllPublicContent,
  getSectionPublicContent,
  healthCheck,
} from '../controllers/publicContentController.js';

const router = Router();

router.get('/health', healthCheck);
router.get('/content/all', getAllPublicContent);
router.get('/content/:section', getSectionPublicContent);

export default router;
