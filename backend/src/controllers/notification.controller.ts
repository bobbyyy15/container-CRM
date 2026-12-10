import { Request, Response } from 'express';
import { supabaseAdmin } from '../config/supabase';
import { hasPasswordSignIn, signsInWithOtherProvider } from '../utils/invites';

export const PASSWORD_SUGGESTED = 'password_suggested';

export class NotificationController {
  static async list(req: Request, res: Response) {
    try {
      const { data, error } = await supabaseAdmin
        .from('notifications')
        .select('*')
        .eq('profile_id', req.auth!.user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      res.json({ success: true, data, meta: { unread: (data ?? []).filter(n => !n.read).length } });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async markRead(req: Request, res: Response) {
    try {
      const { data, error } = await supabaseAdmin
        .from('notifications')
        .update({ read: true })
        .eq('id', String(req.params.id))
        .eq('profile_id', req.auth!.user.id)
        .select('*')
        .maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ success: false, error: { message: 'Notification not found.' } });
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  static async markAllRead(req: Request, res: Response) {
    try {
      const { error } = await supabaseAdmin
        .from('notifications')
        .update({ read: true })
        .eq('profile_id', req.auth!.user.id)
        .eq('read', false);
      if (error) throw error;
      res.json({ success: true, data: null });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  /**
   * A one-time nudge for people who only sign in with Google: setting a password is
   * encouraged as a backup. Created at most once per person (even after it's read), and
   * only while they still have no password. Safe to call on every app load.
   */
  static async suggestPassword(req: Request, res: Response) {
    try {
      const id = req.auth!.user.id;
      const { data: auth, error: authError } = await supabaseAdmin.auth.admin.getUserById(id);
      if (authError || !auth?.user) throw authError ?? new Error('Account not found.');
      // Only for people who get in another way (Google). An invite that's still waiting for
      // its password is handled by the set-password screen, not this.
      if (hasPasswordSignIn(auth.user) || !signsInWithOtherProvider(auth.user)) {
        return res.json({ success: true, data: { created: false } });
      }

      const { count, error: countError } = await supabaseAdmin
        .from('notifications').select('id', { count: 'exact', head: true })
        .eq('profile_id', id).eq('type', PASSWORD_SUGGESTED);
      if (countError) throw countError;
      if ((count ?? 0) > 0) return res.json({ success: true, data: { created: false } });

      const { error } = await supabaseAdmin.from('notifications').insert({
        profile_id: id,
        type: PASSWORD_SUGGESTED,
        title: 'Set a password for your account',
        message: 'For your account’s safety, we encourage adding a password as a backup way to sign in. You can set one in Account Settings.',
      });
      if (error) throw error;
      res.json({ success: true, data: { created: true } });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }
}
