// A light password-strength estimate for the set-password screen. It rewards length
// first (a long phrase beats a short jumble), then variety, and knocks down the
// patterns people reach for first. It is a hint, not a gate: only MIN_PASSWORD and
// the "too common" check block the form.

export const MIN_PASSWORD = 8;

export type Strength = {
  /** 0 = can't use it, 1 weak, 2 fair, 3 good, 4 strong */
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  hint: string;
};

const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssword', 'p@ssw0rd',
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234',
  'qwerty123', 'qwertyuiop', 'asdfghjkl', 'iloveyou', 'abc12345', 'abcd1234', 'letmein1',
  'welcome1', 'welcome123', 'admin123', 'changeme', 'trustno1', 'sunshine', 'princess',
  'container', 'containers', 'containercrm', 'container123',
]);

// Runs like "abcd", "4321" or "qwer" that add length without adding guesses.
const SEQUENCES = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const hasSequence = (s: string) => {
  const low = s.toLowerCase();
  for (const seq of SEQUENCES) {
    for (let i = 0; i + 4 <= seq.length; i++) {
      const run = seq.slice(i, i + 4);
      if (low.includes(run) || low.includes([...run].reverse().join(''))) return true;
    }
  }
  return false;
};

export function passwordStrength(password: string, email = ''): Strength {
  const pw = password;
  if (pw.length < MIN_PASSWORD) {
    const left = MIN_PASSWORD - pw.length;
    return { score: 0, label: 'Too short', hint: `Add ${left} more character${left === 1 ? '' : 's'}.` };
  }

  const low = pw.toLowerCase();
  // "denrei.angeles+invite@…" → "denreiangeles": the part people reuse in passwords.
  const local = (email.split('@')[0] ?? '').split('+')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
  const stripped = low.replace(/[^a-z]/g, '');
  if (COMMON.has(low) || COMMON.has(stripped) || (local.length >= 4 && low.replace(/[^a-z0-9]/g, '').includes(local))) {
    return { score: 0, label: 'Too easy to guess', hint: 'Avoid common passwords and your email name.' };
  }

  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(pw)).length;
  const unique = new Set(pw).size;

  let score = pw.length >= 20 ? 4 : pw.length >= 16 ? 3 : pw.length >= 12 ? 2 : 1;
  if (classes >= 3) score += 1;
  if (unique <= 3 || /(.)\1{3,}/.test(pw)) score = 1; // "aaaaaaaa", "abababab"
  else if (hasSequence(pw)) score -= 1;
  score = Math.max(1, Math.min(4, score));

  const s = score as Strength['score'];
  if (s === 4) return { score: s, label: 'Strong', hint: 'Nice. This would be hard to guess.' };
  if (s === 3) return { score: s, label: 'Good', hint: 'A few more characters would make it stronger.' };
  if (s === 2) return {
    score: s, label: 'Fair',
    hint: classes < 3 ? 'Mix in capitals, numbers or symbols.' : 'Make it longer. A short phrase works well.',
  };
  return {
    score: s, label: 'Weak',
    hint: unique <= 3 || /(.)\1{3,}/.test(pw) ? 'Avoid repeating the same characters.'
      : hasSequence(pw) ? 'Avoid runs like "1234" or "abcd".'
      : 'Make it longer, or try a short phrase of unrelated words.',
  };
}
