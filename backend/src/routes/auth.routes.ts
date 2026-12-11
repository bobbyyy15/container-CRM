import { Router } from 'express';
import { GoogleAuthController } from '../controllers/google.controller';
import { AuthController } from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

// No auth required: these run before the user has a session. Username sign-in and
// password reset happen server-side so a username never reveals its email.
router.post('/username-login', AuthController.usernameLogin);
router.post('/username-reset', AuthController.usernameReset);

router.get('/me', requireAuth, AuthController.me);

router.get('/google/status', requireAuth, GoogleAuthController.status);
router.post('/google/sync-provider', requireAuth, GoogleAuthController.syncProvider);
router.get('/google', requireAuth, GoogleAuthController.getAuthUrl);
// Callback cannot requireAuth because Google redirects here directly without JWT header.
// It only hands the code to the signed-in CRM page, which finishes with /google/complete.
router.get('/google/callback', GoogleAuthController.callback);
router.post('/google/complete', requireAuth, GoogleAuthController.complete);
router.delete('/google', requireAuth, GoogleAuthController.disconnect);

export default router;
