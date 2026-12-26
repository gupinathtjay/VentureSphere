import { Router } from 'express';
import { getFirebaseAppletConfig } from '../config/firebaseAdmin.ts';
import { getStripeSecretDiagnostics, getStripeSecretKeyStatus } from '../services/payment/StripeGateway.ts';

const router = Router();
const isProduction = process.env.NODE_ENV === 'production';

router.get('/', (_req, res) => {
  const firebaseConfigured = Boolean(getFirebaseAppletConfig());
  const stripeConfigured = getStripeSecretKeyStatus().valid;
  res.json({
    status: 'ok',
    service: 'VentureSphere API',
    firebaseConfigured,
    stripeConfigured,
    ...(!isProduction ? { stripeDebug: getStripeSecretDiagnostics() } : {}),
    timestamp: new Date().toISOString(),
  });
});

export default router;
