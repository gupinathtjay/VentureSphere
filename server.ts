import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { requireAuth } from './server/middleware/auth.ts';
import { apiLimiter, uploadLimiter } from './server/middleware/rateLimit.ts';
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

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline HTTP security headers (intentionally omits X-Frame-Options for AI Studio iframe compatibility)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Raw body parser MUST be registered before express.json() for Stripe webhook signature verification
  app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), handleStripeWebhook);

  // Image upload endpoint allows up to 8 MB JSON payload (base64 for <= 5 MB image) without raising global body limit
  app.post(
    '/api/products/upload-image',
    uploadLimiter,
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
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found.' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
      void next;
    });
  }

  // Global error handler — prevents stack traces or raw body parser internals from leaking
  app.use(
    (
      err: Error & { status?: number; statusCode?: number; type?: string },
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status =
        typeof err.statusCode === 'number'
          ? err.statusCode
          : typeof err.status === 'number'
            ? err.status
            : 500;
      if (req.path.startsWith('/api/') || err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
        const message =
          err.type === 'entity.parse.failed'
            ? 'Malformed JSON request body.'
            : err.type === 'entity.too.large'
              ? 'Request payload exceeds the allowed size limit.'
              : isProduction && status >= 500
                ? 'An internal server error occurred.'
                : err.message || 'Request failed.';
        res.status(status).json({ error: message });
        return;
      }
      res.status(status).send(isProduction ? 'Internal Server Error' : err.message || 'Error');
    },
  );

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VentureSphere server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start VentureSphere server:', error);
  process.exit(1);
});
