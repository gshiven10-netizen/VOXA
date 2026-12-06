import { Router } from 'express';
import { ensureDefaultCategories } from '../utils/bootstrapDefaults.js';

const router = Router();

// GET /api/v1/categories
router.get('/', async (_req, res, next) => {
  try {
    const categories = await ensureDefaultCategories();

    res.json({
      success: true,
      data: categories,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
