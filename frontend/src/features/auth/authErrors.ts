/**
 * Supabase and Google report sign-in failures as raw codes in the address
 * (?error=access_denied, #error_code=otp_expired...). This turns them into
 * something a person can act on. `null` means "nothing went wrong that needs
 * saying", e.g. they cancelled on Google's screen themselves.
 */

/** error is the OAuth-style field (access_denied, server_error); code is Supabase's
 *  more specific error_code (otp_expired, signup_disabled), when it sends one. */
export type UrlAuthError = { error: string; code: string; description: string };

/** The error Supabase or Google put in the query string or hash, if any. */
export const readUrlAuthError = (): UrlAuthError | null => {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const get = (key: string) => query.get(key) || hash.get(key) || '';
  const error = get('error');
  const code = get('error_code');
  const description = get('error_description').replace(/\+/g, ' ');
  return error || code || description ? { error, code, description } : null;
};

export const friendlyAuthError = ({ error, code, description }: UrlAuthError): string | null => {
  const text = `${code} ${description}`.toLowerCase();
  if (code === 'otp_expired' || /expired|already used|invalid.*(link|token)/.test(text)) {
    return 'That link has expired or was already used. Ask your admin to send a new invite, or use Forgot password.';
  }
  if (code === 'signup_disabled' || /signups? not allowed|sign.?ups? (are|is) disabled/.test(text)) {
    return "There's no Container CRM account for that address. Ask your admin to invite you.";
  }
  if (/email.*(not confirmed|unverified)/.test(text)) {
    return 'Confirm your email address first, using the link we sent you.';
  }
  // Supabase also sends error=access_denied for expired links (above), so this only
  // means "cancelled" once nothing more specific matched: they pressed Cancel or Back
  // on Google's consent screen.
  if (error === 'access_denied' || /user (cancelled|canceled|denied)/.test(text)) return null;
  if ([error, code].some(c => ['server_error', 'unexpected_failure', 'temporarily_unavailable'].includes(c))) {
    return "Sign-in didn't go through on our side. Try again in a moment.";
  }
  // Anything else: keep Supabase's sentence if it gave one, never a bare code.
  return description && !/^[a-z_]+$/.test(description)
    ? description
    : "Sign-in didn't finish. Try again, or ask your admin for help.";
};
