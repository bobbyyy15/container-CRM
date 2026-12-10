import type { User } from '@supabase/supabase-js';

/**
 * Invited, and hasn't finished setting up: no password yet and no Google sign-in.
 * Opening the invite link signs the person in, so "has signed in" is not the same as
 * "accepted": someone can open the link and leave before choosing a password. This
 * mirrors needsInvitePassword in the frontend's App.tsx; keep the two in step.
 */
type InviteUser = Pick<User, 'invited_at' | 'user_metadata' | 'identities'> & Partial<Pick<User, 'app_metadata'>>;

export const isPendingInvite = (user: InviteUser | null | undefined) =>
  Boolean(user?.invited_at && !user.user_metadata?.password_set && !signsInWithOtherProvider(user));

/**
 * Has a sign-in other than email and password, e.g. Google. Checks both places Supabase
 * records it: `identities` is missing from auth.admin.listUsers results (the Users page),
 * while app_metadata.providers is always there.
 */
export const signsInWithOtherProvider = (user: InviteUser) =>
  [...(user.identities ?? []).map(identity => identity.provider), ...((user.app_metadata?.providers as string[] | undefined) ?? [])]
    .some(provider => provider !== 'email');

/** Opened the invite link already, so Supabase treats the address as verified. */
export const hasOpenedLink = (user: Pick<User, 'email_confirmed_at' | 'last_sign_in_at'>) =>
  Boolean(user.email_confirmed_at || user.last_sign_in_at);

/**
 * Can sign in with a password. Supabase doesn't record this on its own: people who
 * registered with a password have the "email" provider; invited people only once they
 * set one (password_set, written by every set/change password form). Mirrors
 * hasPassword in frontend/src/features/auth/accountPassword.ts.
 */
export const hasPasswordSignIn = (user: InviteUser) => {
  if (user.user_metadata?.password_set) return true;
  const providers = [...(user.identities ?? []).map(identity => identity.provider), ...((user.app_metadata?.providers as string[] | undefined) ?? [])];
  return providers.includes('email') && !user.invited_at;
};
