import { Request, Response } from 'express';
import { createClient, type User } from '@supabase/supabase-js';
import { ZodError } from 'zod';
import { supabaseAdmin, supabaseDynamic } from '../config/supabase';
import { env } from '../config/env';
import { InviteUserSchema } from '../schemas/admin.schema';
import { logAdminAction } from '../utils/audit';
import { isPendingInvite, hasOpenedLink } from '../utils/invites';

export { isPendingInvite };

/**
 * Admin invites. The admin picks the email, name and role; Supabase sends the invite
 * email and the person sets their own password from the link (the "set your password"
 * screen in the frontend). The account, profile and a fresh PIC exist from the moment of
 * the invite (handle_new_user), so the person shows on Users straight away as Invited.
 *
 * The role is written to the profile here, by the server. It is never read from user
 * metadata, which the person could edit themselves.
 */

const ROLE_LABEL: Record<string, string> = { admin: 'Admin', sales_manager: 'Sales manager', procurement: 'Procurement', operations: 'Operations' };

// Tables that hold records owned by a PIC. A cancelled invite's PIC is only deleted when empty.
const PIC_OWNED: [string, string][] = [
  ['prospect_clients', 'pic_id'],
  ['warm_leads', 'pic_id'],
  ['inquiries', 'pic_id'],
  ['quotations', 'pic_id'],
  ['sales', 'pic_id'],
  ['customer_accounts', 'owner_pic_id'],
  ['companies', 'account_owner_pic_id'],
];

// A separate client for sending sign-in emails, so nothing it does can touch the shared
// admin client's auth state.
const otpClient = () => createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false, flowType: 'implicit' },
});

const redirectTo = () => env.FRONTEND_URL;

/**
 * Display-only details for the invite email template ({{ .Data.invited_by }},
 * {{ .Data.role_label }}). The real role is set on the profile by the server; nothing
 * reads it back from here.
 */
const emailDetails = async (req: Request, role: string, fullName?: string) => {
  const { data: admin } = await supabaseAdmin
    .from('profiles').select('full_name, username, email').eq('id', req.auth!.user.id).maybeSingle();
  return {
    ...(fullName ? { full_name: fullName } : {}),
    invited_by: admin?.full_name || admin?.username || 'An admin',
    role_label: ROLE_LABEL[role] ?? 'a team member',
  };
};

/**
 * True when Supabase created nothing wrong but could not send the email: no email service
 * connected (the built-in one only sends to the project's team), the hourly limit, or an
 * SMTP failure. The admin can still copy the link and send it themselves.
 */
const isEmailDeliveryError = (error: { status?: number; code?: string; message?: string }) =>
  error.status === 429
  || (error.status !== undefined && error.status >= 500)
  || ['over_email_send_rate_limit', 'email_address_not_authorized'].includes(error.code ?? '')
  || /sending|send email|rate limit|not authorized|smtp/i.test(error.message ?? '');

const isAlreadyRegistered = (error: { code?: string; message?: string }) =>
  error.code === 'email_exists' || error.code === 'user_already_exists' || /already (been )?registered|already exists/i.test(error.message ?? '');

const fail = (res: Response, status: number, message: string) =>
  res.status(status).json({ success: false, error: { message } });

/** The invited (not yet signed in) auth user for a profile id, or an error response. */
const loadPendingInvite = async (res: Response, id: string) => {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(id);
  if (error || !data?.user) { fail(res, 404, 'User not found.'); return null; }
  if (!isPendingInvite(data.user)) {
    fail(res, 409, 'This person has already set their password and signed in.');
    return null;
  }
  return data.user;
};

/**
 * A fresh invite link, without sending an email. It replaces any earlier link. Once the
 * person has opened an invite, Supabase won't make another for that address, so they
 * get a one-time sign-in link instead; it lands on the same set-password screen.
 */
const generateInviteLink = async (email: string, metadata?: Record<string, string>, opened = false) => {
  const { data, error } = await supabaseAdmin.auth.admin.generateLink(
    opened
      ? { type: 'magiclink', email, options: { redirectTo: redirectTo() } }
      : { type: 'invite', email, options: { redirectTo: redirectTo(), ...(metadata ? { data: metadata } : {}) } },
  );
  if (error) throw error;
  return { user: data.user, link: data.properties.action_link };
};

export class InviteController {
  static async invite(req: Request, res: Response) {
    let createdUserId: string | null = null;
    try {
      const { email, fullName, role } = InviteUserSchema.parse(req.body);

      const { data: existing, error: existingError } = await supabaseAdmin
        .from('profiles').select('id').ilike('email', email).limit(1).maybeSingle();
      if (existingError) throw existingError;
      if (existing) return fail(res, 409, 'Someone with that email already has an account.');

      // full_name names the new PIC; the rest is only shown in the invite email.
      const metadata = await emailDetails(req, role, fullName);
      let emailSent = true;
      let link: string | null = null;
      let user: User | null = null;

      const invited = await supabaseAdmin.auth.admin.inviteUserByEmail(email, { data: metadata, redirectTo: redirectTo() });
      if (invited.error) {
        if (isAlreadyRegistered(invited.error)) return fail(res, 409, 'Someone with that email already has an account.');
        if (!isEmailDeliveryError(invited.error)) throw invited.error;
        // Supabase could not send the email: create the account with a link to hand over instead.
        const generated = await generateInviteLink(email, metadata);
        user = generated.user;
        link = generated.link;
        emailSent = false;
      } else {
        user = invited.data.user;
      }
      if (!user) throw new Error('Supabase did not return the new account.');
      createdUserId = user.id;

      // The profile and PIC were created by handle_new_user; set what the admin chose.
      // Invited people skip the sign-up approval and domain rules: an admin let them in.
      const { data: profile, error: profileError } = await supabaseAdmin
        .from('profiles')
        .update({ role, status: 'active', ...(fullName ? { full_name: fullName } : {}) })
        .eq('id', user.id)
        .select('id, email, username, full_name, role, status, created_at')
        .maybeSingle();
      if (profileError) throw profileError;
      if (!profile) throw new Error('The account was created but its profile was not. Nothing was kept; try again.');

      await logAdminAction(req, {
        action: 'user.invite', targetType: 'profile', targetId: user.id,
        summary: `Invited ${email} as ${ROLE_LABEL[role]}${emailSent ? '' : ' (link copied, email not sent)'}`,
        details: { email, role, emailSent },
      });
      res.status(201).json({ success: true, data: { profile, emailSent, link } });
    } catch (error: any) {
      // Don't leave a half-made account behind if the profile step failed.
      if (createdUserId) {
        const id = createdUserId;
        await Promise.resolve(supabaseAdmin.from('pics').delete().eq('profile_id', id)).catch(() => {});
        await supabaseAdmin.auth.admin.deleteUser(id).catch(() => {});
      }
      if (error instanceof ZodError) return fail(res, 400, error.issues[0]?.message ?? 'Check the invite details.');
      fail(res, 400, error.message ?? 'Could not send the invite.');
    }
  }

  static async resend(req: Request, res: Response) {
    try {
      const user = await loadPendingInvite(res, req.params.id as string);
      if (!user) return;
      const { data: profile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).maybeSingle();
      const { invited_by, role_label } = await emailDetails(req, profile?.role ?? '');
      const details = { ...(user.user_metadata ?? {}), invited_by, role_label };
      // Supabase sends invite emails only to addresses nobody has verified yet. If they
      // opened an earlier invite, update the details and send a sign-in link instead
      // (Supabase's "Magic link" email template), which lands on the set-password screen.
      let error: { status?: number; code?: string; message?: string } | null = null;
      if (hasOpenedLink(user)) {
        await supabaseAdmin.auth.admin.updateUserById(user.id, { user_metadata: details });
        ({ error } = await otpClient().auth.signInWithOtp({
          email: user.email!,
          options: { shouldCreateUser: false, emailRedirectTo: redirectTo() },
        }));
      } else {
        ({ error } = await supabaseAdmin.auth.admin.inviteUserByEmail(user.email!, { redirectTo: redirectTo(), data: details }));
      }
      if (error) {
        if (isEmailDeliveryError(error)) {
          return fail(res, 502, 'Supabase could not send the email. Use Copy invite link and send it yourself.');
        }
        throw error;
      }
      await logAdminAction(req, {
        action: 'user.invite_resend', targetType: 'profile', targetId: user.id,
        summary: `Resent the invite to ${user.email}`,
      });
      res.json({ success: true, data: { emailSent: true } });
    } catch (error: any) {
      fail(res, 400, error.message ?? 'Could not resend the invite.');
    }
  }

  static async link(req: Request, res: Response) {
    try {
      const user = await loadPendingInvite(res, req.params.id as string);
      if (!user) return;
      const { link } = await generateInviteLink(user.email!, undefined, hasOpenedLink(user));
      await logAdminAction(req, {
        action: 'user.invite_link', targetType: 'profile', targetId: user.id,
        summary: `Copied a new invite link for ${user.email}`,
      });
      res.json({ success: true, data: { link } });
    } catch (error: any) {
      fail(res, 400, error.message ?? 'Could not make an invite link.');
    }
  }

  static async cancel(req: Request, res: Response) {
    try {
      const user = await loadPendingInvite(res, req.params.id as string);
      if (!user) return;

      // Deleting the account deletes the profile, but only unlinks the PIC. Remove the
      // PIC too, unless someone already moved records onto it.
      const { data: pics, error: picError } = await supabaseAdmin.from('pics').select('id, name').eq('profile_id', user.id);
      if (picError) throw picError;
      for (const pic of pics ?? []) {
        for (const [table, column] of PIC_OWNED) {
          const { count, error } = await supabaseDynamic.from(table).select('id', { count: 'exact', head: true }).eq(column, pic.id);
          if (error) throw error;
          if ((count ?? 0) > 0) {
            return fail(res, 409, `${pic.name} already owns records. Transfer them to someone else before cancelling this invite.`);
          }
        }
      }
      if (pics?.length) {
        const { error } = await supabaseAdmin.from('pics').delete().in('id', pics.map(p => p.id));
        if (error) throw error;
      }
      const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(user.id);
      if (deleteError) throw deleteError;

      await logAdminAction(req, {
        action: 'user.invite_cancel', targetType: 'profile', targetId: null,
        summary: `Cancelled the invite for ${user.email}`,
        details: { email: user.email },
      });
      res.json({ success: true });
    } catch (error: any) {
      fail(res, 400, error.message ?? 'Could not cancel the invite.');
    }
  }
}
