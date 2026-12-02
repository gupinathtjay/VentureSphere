import { Router } from 'express';
import { getFirebaseAppletConfig } from '../config/firebaseAdmin.ts';
import { getStripeSecretDiagnostics, getStripeSecretKeyStatus } from '../services/payment/StripeGateway.ts';

const router = Router();

router.get('/', (_req, res) => {
  const firebaseConfigured = Boolean(getFirebaseAppletConfig());
  const stripeDebug = getStripeSecretDiagnostics();
  res.json({
    status: 'ok',
    service: 'VentureSphere API',
    firebaseConfigured,
    stripeConfigured: getStripeSecretKeyStatus().valid,
    stripeDebug,
    timestamp: new Date().toISOString(),
  });
});

export default router;
