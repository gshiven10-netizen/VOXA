import { Router } from 'express';
import { prisma } from '../db.js';
import { ensureDefaultSupportResources } from '../utils/bootstrapDefaults.js';

const router = Router();

// GET /api/v1/support-resources?region=India
// Public crisis & wellbeing resources. Data is admin-managed, seeded with
// verified Indian helplines. VOXA itself is not an emergency service.
router.get('/', async (req, res, next) => {
  try {
    const region = typeof req.query.region === 'string' ? req.query.region : 'India';
    await ensureDefaultSupportResources();
    const resources = await prisma.supportResource.findMany({
      where: { isActive: true, region },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        title: true,
        organization: true,
        helplineNumber: true,
        websiteUrl: true,
        description: true,
        isCrisisService: true,
        operatingHours: true,
      },
    });
    res.json({ success: true, data: { items: resources } });
  } catch (err) {
    next(err);
  }
});

export default router;
