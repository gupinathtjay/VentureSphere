import { Router, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { importLimiter } from '../middleware/rateLimit.ts';
import { fetchAndExtractProductMetadata, FRIENDLY_IMPORT_FALLBACK } from '../services/productImporter.ts';

const router = Router();

const importUrlSchema = z.object({
  url: z.string().trim().min(8).max(800),
});

router.post('/import-url', importLimiter, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = importUrlSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: 'Please enter a valid http:// or https:// product URL.',
    });
    return;
  }

  const result = await fetchAndExtractProductMetadata(parsed.data.url);
  if (!result.ok) {
    res.status(200).json({
      success: false,
      message: result.message || FRIENDLY_IMPORT_FALLBACK,
      reason: result.reason,
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: result.data,
  });
});

export default router;
