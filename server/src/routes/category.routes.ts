import { Router } from 'express';
import { prisma } from '../db.js';

const router = Router();

// GET /api/v1/categories
router.get('/', async (_req, res, next) => {
  try {
    const categories = await prisma.supportCategory.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });

    res.json({
      success: true,
      data: categories,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
