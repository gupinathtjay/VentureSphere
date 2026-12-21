import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { requireAuth } from './server/middleware/auth.ts';
import { apiLimiter } from './server/middleware/rateLimit.ts';
import healthRouter from './server/routes/health.ts';
import paymentsRouter, { handleStripeWebhook } from './server/routes/payments.ts';
import productsRouter from './server/routes/products.ts';
import promotionsRouter from './server/routes/promotions.ts';
import {
  handleProductImageUpload,
  handleServeMediaAsset,
  handleServeUploadedImage,
} from './server/routes/uploads.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();

  app.set('trust proxy', 1);

  // Raw body parser MUST be registered before express.json() for Stripe webhook signature verification
  app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), handleStripeWebhook);

  // Image upload endpoint allows up to 8 MB JSON payload (base64 for <= 5 MB image) without raising global body limit
  app.post(
    '/api/products/upload-image',
    apiLimiter,
    express.json({ limit: '8mb' }),
    requireAuth,
    handleProductImageUpload,
  );
  app.get('/api/media/:mediaId', handleServeMediaAsset);
  app.get('/api/uploads/:filename', handleServeUploadedImage);

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));
  app.use('/api', apiLimiter);

  app.use('/api/health', healthRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/promotions', promotionsRouter);

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VentureSphere server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start VentureSphere server:', error);
  process.exit(1);
});
