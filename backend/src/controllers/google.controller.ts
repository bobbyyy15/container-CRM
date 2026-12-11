import { Request, Response } from 'express';
import { getGoogleOAuthConfig } from '../config/env';
import { GoogleOAuthService, GoogleTokenRejectedError } from '../services/google-oauth.service';

const queryValue = (value: unknown) => typeof value === 'string' ? value : null;

export class GoogleAuthController {
  static async syncProvider(req: Request, res: Response) {
    try {
      const { refresh_token } = req.body;
      if (typeof refresh_token !== 'string' || !refresh_token) {
        return res.status(400).json({ success: false, error: { message: 'Missing refresh token' } });
      }

      // The email is deliberately NOT taken from the body -- the service reads the
      // account identity from Google after validating the token. Callers may still
      // send one; it is ignored.
      await GoogleOAuthService.syncProviderToken(req.auth!.user.id, refresh_token);
      res.json({ success: true, data: { connected: true } });
    } catch (error: any) {
      const rejected = error instanceof GoogleTokenRejectedError;
      console.warn(JSON.stringify({
        level: 'warn',
        event: 'google_sync_failed',
        requestId: req.requestId,
        message: error.message,
      }));
      res.status(rejected ? 422 : 500).json({
        success: false,
        error: { code: rejected ? 'GOOGLE_TOKEN_REJECTED' : 'GOOGLE_SYNC_FAILED', message: error.message },
        requestId: req.requestId,
      });
    }
  }
  static async status(req: Request, res: Response) {
    try {
      const status = await GoogleOAuthService.getStatus(req.auth!.user.id);
      res.json({ success: true, data: status, requestId: req.requestId });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: { code: 'GOOGLE_STATUS_FAILED', message: error.message },
        requestId: req.requestId,
      });
    }
  }

  static async getAuthUrl(req: Request, res: Response) {
    try {
      const url = await GoogleOAuthService.createAuthorizationUrl(req.auth!.user.id);
      res.json({ success: true, data: { url }, requestId: req.requestId });
    } catch (error: any) {
      res.status(503).json({
        success: false,
        error: { code: 'GOOGLE_OAUTH_UNAVAILABLE', message: error.message },
        requestId: req.requestId,
      });
    }
  }

  /**
   * Google redirects here after consent. This request carries no CRM session, so it
   * can't know whose browser it is. Instead of saving the connection here, it passes
   * the one-time code back to the CRM page (in the URL fragment, which browsers don't
   * send to servers or log), and the signed-in page finishes with POST /google/complete.
   * That way a consent link someone else started can't attach your Google account to
   * theirs.
   */
  static async callback(req: Request, res: Response) {
    const code = queryValue(req.query.code);
    const state = queryValue(req.query.state);
    const googleError = queryValue(req.query.error);

    try {
      const { frontendUrl } = getGoogleOAuthConfig();
      const redirect = new URL(frontendUrl);

      if (googleError) {
        redirect.searchParams.set('google_sync', 'cancelled');
        return res.redirect(redirect.toString());
      }

      if (!code || !state) {
        return res.status(400).send('Missing Google authorization code or state.');
      }

      redirect.searchParams.set('google_sync', 'pending');
      redirect.hash = new URLSearchParams({ google_code: code, google_state: state }).toString();
      return res.redirect(redirect.toString());
    } catch (error: any) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'google_oauth_callback_failed',
        requestId: req.requestId,
        message: error.message,
      }));
      return res.status(400).send(`Google connection failed. Request ID: ${req.requestId}`);
    }
  }

  // POST /api/v1/auth/google/complete -- the signed-in page finishing the connection it started.
  static async complete(req: Request, res: Response) {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const state = typeof req.body?.state === 'string' ? req.body.state : '';
    if (!code || !state || code.length > 2048 || state.length > 256) {
      return res.status(400).json({ success: false, error: { message: 'Missing Google authorization code or state.' } });
    }
    try {
      const result = await GoogleOAuthService.completeAuthorization(code, state, req.auth!.user.id);
      res.json({ success: true, data: { connected: true, email: result.email }, requestId: req.requestId });
    } catch (error: any) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'google_oauth_complete_failed',
        requestId: req.requestId,
        message: error.message,
      }));
      res.status(400).json({
        success: false,
        error: { code: 'GOOGLE_CONNECT_FAILED', message: error.message },
        requestId: req.requestId,
      });
    }
  }

  static async disconnect(req: Request, res: Response) {
    try {
      await GoogleOAuthService.disconnect(req.auth!.user.id);
      res.json({ success: true, data: { connected: false }, requestId: req.requestId });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: { code: 'GOOGLE_DISCONNECT_FAILED', message: error.message },
        requestId: req.requestId,
      });
    }
  }
}
