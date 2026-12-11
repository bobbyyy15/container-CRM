/**
 * Usernames are a shortcut for signing in: "denrei" instead of the full email address.
 * Admins set them on the Users page; nobody else can change them.
 */

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 32;

/** Lowercase so "Denrei" and "denrei" are the same username everywhere. */
export const normalizeUsername = (value: string) => value.trim().toLowerCase();

/** Returns what is wrong with a (normalized) username, or null when it is fine. */
export const usernameProblem = (username: string): string | null => {
  if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
    return `Use ${USERNAME_MIN} to ${USERNAME_MAX} characters.`;
  }
  if (username.includes('@')) return 'A username can’t contain @, so it never looks like an email address.';
  if (!/^[a-z0-9._-]+$/.test(username)) return 'Use only letters, numbers, dots, dashes and underscores.';
  if (!/^[a-z0-9]/.test(username)) return 'Start with a letter or number.';
  return null;
};

/** Escapes LIKE wildcards so an ilike() lookup matches the text exactly (case aside). */
export const escapeLike = (value: string) => value.replace(/[\\%_]/g, ch => `\\${ch}`);
