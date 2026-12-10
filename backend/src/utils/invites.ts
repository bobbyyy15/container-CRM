import type { User } from '@supabase/supabase-js';

/**
 * Invited, and hasn't finished setting up: no password yet and no Google sign-in.
 * Opening the invite link signs the person in, so "has signed in" is not the same as
 * "accepted": someone can open the link and leave before choosing a password. This
 * mirrors needsInvitePassword in the frontend's App.tsx; keep the two in step.
 */
export const isPendingInvite = (user: Pick<User, 'invited_at' | 'user_metadata' | 'identities'> | null | undefined) =>
  Boolean(
    user?.invited_at
    && !user.user_metadata?.password_set
    && !(user.identities ?? []).some(identity => identity.provider !== 'email'),
  );

/** Opened the invite link already, so Supabase treats the address as verified. */
export const hasOpenedLink = (user: Pick<User, 'email_confirmed_at' | 'last_sign_in_at'>) =>
  Boolean(user.email_confirmed_at || user.last_sign_in_at);
