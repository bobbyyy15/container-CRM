// A light password-strength estimate for the set-password and register screens.
// The score counts four checks: upper and lower case, a number, a symbol, and 12+
// characters. Repeats and keyboard runs knock it down. It is a hint, not a gate:
// only MIN_PASSWORD and the "too easy to guess" check block the form.

export const MIN_PASSWORD = 8;
export const LONG_PASSWORD = 12;

export type Checks = { mixedCase: boolean; number: boolean; symbol: boolean; long: boolean };

export const CHECK_LABELS: { key: keyof Checks; label: string }[] = [
  { key: 'mixedCase', label: 'Upper and lower case' },
  { key: 'number', label: 'A number' },
  { key: 'symbol', label: 'A symbol' },
  { key: 'long', label: `${LONG_PASSWORD}+ characters` },
];

export type Strength = {
  /** 0 = can't use it, 1 weak, 2 fair, 3 good, 4 strong */
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  hint: string;
  checks: Checks;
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
  const checks: Checks = {
    mixedCase: /[a-z]/.test(pw) && /[A-Z]/.test(pw),
    number: /\d/.test(pw),
    symbol: /[^A-Za-z0-9]/.test(pw),
    long: pw.length >= LONG_PASSWORD,
  };

  if (pw.length < MIN_PASSWORD) {
    const left = MIN_PASSWORD - pw.length;
    return { score: 0, label: 'Too short', hint: `Add ${left} more character${left === 1 ? '' : 's'}.`, checks };
  }

  const low = pw.toLowerCase();
  // "denrei.angeles+invite@…" → "denreiangeles": the part people reuse in passwords.
  const local = (email.split('@')[0] ?? '').split('+')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
  const stripped = low.replace(/[^a-z]/g, '');
  if (COMMON.has(low) || COMMON.has(stripped) || (local.length >= 4 && low.replace(/[^a-z0-9]/g, '').includes(local))) {
    return { score: 0, label: 'Too easy to guess', hint: 'Avoid common passwords and your email name.', checks };
  }

  const met = Object.values(checks).filter(Boolean).length;
  const repeats = new Set(pw).size <= 3 || /(.)\1{3,}/.test(pw); // "aaaaaaaa", "abababab"
  const runs = hasSequence(pw);

  let score = Math.max(1, met);
  if (repeats) score = 1;
  else if (runs) score = Math.max(1, score - 1);
  const s = score as Strength['score'];

  const label = ['', 'Weak', 'Fair', 'Good', 'Strong'][s];
  if (repeats) return { score: s, label, hint: 'Avoid repeating the same characters.', checks };
  if (runs) return { score: s, label, hint: 'Avoid runs like "1234" or "abcd".', checks };
  if (s === 4) return { score: s, label, hint: 'Nice. This would be hard to guess.', checks };

  const missing = CHECK_LABELS.filter(c => !checks[c.key]).map(c => c.key);
  const phrase: Record<keyof Checks, string> = {
    mixedCase: /[A-Z]/.test(pw) ? 'a lowercase letter' : 'a capital letter', number: 'a number', symbol: 'a symbol', long: 'more characters',
  };
  return { score: s, label, hint: `Try adding ${missing.slice(0, 2).map(k => phrase[k]).join(' and ')}.`, checks };
}
