/**
 * The "finish setting up your account" reminder (NotificationController.suggestAccountSetup).
 *
 * Sent once per sign-in to people who have never opened Account settings, listing
 * what their account is still missing. Opening Account settings stops it for good.
 */

export const ACCOUNT_SETUP = 'account_setup';
export const SEEN_KEY = 'account_settings_seen_at';

type SetupProfile = {
  email?: string | null;
  username?: string | null;
  full_name?: string | null;
  avatar_path?: string | null;
  phone?: string | null;
};

/**
 * A name that was never really entered: blank, or the same as the email's first part
 * or the username (what sign-up fills in when nothing better is known).
 */
export const looksUnset = (profile: SetupProfile) => {
  const name = (profile.full_name ?? '').trim().toLowerCase();
  if (!name) return true;
  const local = (profile.email ?? '').split('@')[0].toLowerCase();
  const username = (profile.username ?? '').toLowerCase();
  return name === local || name === username || !name.includes(' ');
};

const list = (items: string[]) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/** What's missing, in the words the notification uses. */
export const missingSetup = (profile: SetupProfile) => {
  const missing: string[] = [];
  if (!profile.avatar_path) missing.push('a profile picture');
  if (looksUnset(profile)) missing.push('your full legal name');
  if (!(profile.phone ?? '').trim()) missing.push('a phone number');
  return missing;
};

export const accountSetupMessage = (profile: SetupProfile) => {
  const missing = missingSetup(profile);
  const add = missing.length ? `Add ${list(missing)}, then choose` : 'Choose';
  return `${add} your theme and how amounts are shown (US dollars, pesos or both). It takes a minute in Account settings.`;
};

/** The sign-in session an access token belongs to (a new one each time someone signs in). */
export const sessionIdFromToken = (token: string | undefined): string | null => {
  try {
    const payload = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
    const id = payload?.session_id;
    return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  } catch {
    return null;
  }
};
