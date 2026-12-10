export type AccountUser = {
  email?: string;
  invited_at?: string;
  user_metadata?: Record<string, unknown>;
  app_metadata?: { providers?: string[] };
  identities?: { provider: string }[];
};

const providersOf = (user: AccountUser | undefined) =>
  [...(user?.app_metadata?.providers ?? []), ...(user?.identities ?? []).map(i => i.provider)];

/**
 * Whether this account can sign in with a password. Supabase doesn't say directly:
 * people who registered with a password have the "email" provider; invited people only
 * have one once they set it (password_set, written by every set/change form); people
 * who only ever used Google have neither. Mirrors hasPasswordSignIn in
 * backend/src/utils/invites.ts.
 */
export const hasPassword = (user: AccountUser | undefined) => {
  if (!user) return false;
  if (user.user_metadata?.password_set) return true;
  return providersOf(user).includes('email') && !user.invited_at;
};

/** Sign-in providers other than email and password, e.g. ["Google"]. */
export const otherProviders = (user: AccountUser | undefined) => {
  const names = new Set(providersOf(user));
  names.delete('email');
  return [...names].map(p => p.charAt(0).toUpperCase() + p.slice(1));
};
