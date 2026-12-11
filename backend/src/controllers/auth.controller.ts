import { Request, Response } from 'express';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../config/supabase';
import { env } from '../config/env';
import { AttemptLimiter } from '../utils/attemptLimiter';
import { escapeLike, normalizeUsername, usernameProblem } from '../utils/usernames';

const UsernameLoginSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(200),
});

const UsernameResetSchema = z.object({
  username: z.string().trim().min(1).max(100),
  redirectTo: z.string().url(),
});

/** Same words as a wrong password on the email path, so neither reveals which part was wrong. */
const NO_MATCH = 'That email or username and password don’t match.';
const TOO_MANY = 'Too many sign-in attempts. Wait a few minutes and try again.';

// Per client and per username, so one person guessing can't lock the whole team out.
const byClient = new AttemptLimiter(20, 10 * 60_000);
const byUsername = new AttemptLimiter(8, 10 * 60_000);
const resets = new AttemptLimiter(5, 15 * 60_000);

const clientKey = (req: Request) =>
  String(req.headers['x-real-ip'] ?? '').trim()
  || String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()
  || req.ip
  || 'unknown';

/** A throwaway auth client for one request, so a user session never lands on the shared admin client. */
const authClient = () => createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const emailForUsername = async (raw: string) => {
  const name = normalizeUsername(raw);
  // Anything that can't be a username (including PostgREST's * wildcard) is simply not found.
  if (usernameProblem(name)) return null;
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('email')
    .ilike('username', escapeLike(name))
    .maybeSingle();
  if (error) throw error;
  return data?.email ?? null;
};

export class AuthController {
  // Supabase Auth signs in by email only. Signing in with a username happens here, on the
  // server, so the browser never learns which email a username belongs to, and an unknown
  // username gets exactly the same answer as a wrong password.
  static async usernameLogin(req: Request, res: Response) {
    try {
      const { username, password } = UsernameLoginSchema.parse(req.body);
      const ip = clientKey(req);
      const name = normalizeUsername(username);
      if (byClient.blocked(ip) || byUsername.blocked(name)) {
        return res.status(429).json({ success: false, error: { message: TOO_MANY } });
      }

      const email = await emailForUsername(name);
      const result = email ? await authClient().auth.signInWithPassword({ email, password }) : null;
      if (!result || result.error || !result.data.session) {
        byClient.record(ip);
        byUsername.record(name);
        if (result?.error?.status === 429) return res.status(429).json({ success: false, error: { message: TOO_MANY } });
        return res.status(401).json({ success: false, error: { message: NO_MATCH } });
      }

      byUsername.clear(name);
      const { access_token, refresh_token } = result.data.session;
      res.json({ success: true, data: { access_token, refresh_token } });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: NO_MATCH } });
    }
  }

  // "Forgot password?" with a username. Always answers the same way, whether or not the
  // username exists, and only sends the link back to one of the app's own addresses.
  static async usernameReset(req: Request, res: Response) {
    try {
      const { username, redirectTo } = UsernameResetSchema.parse(req.body);
      const allowed = env.CORS_ORIGINS.split(',').map(o => o.trim()).filter(Boolean);
      if (!allowed.includes(new URL(redirectTo).origin)) throw new Error('bad redirect');

      const ip = clientKey(req);
      if (!resets.blocked(ip)) {
        resets.record(ip);
        const email = await emailForUsername(username);
        if (email) await authClient().auth.resetPasswordForEmail(email, { redirectTo });
      }
    } catch {
      // Fall through to the same answer.
    }
    res.json({ success: true });
  }

  // Lets the frontend know its own role/status without querying `profiles` directly (which
  // is authenticated-only anyway) -- requireAuth already resolved this for the request.
  static async me(req: Request, res: Response) {
    res.json({ success: true, data: req.auth!.profile });
  }
}
