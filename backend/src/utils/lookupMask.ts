/**
 * Client lookup (GET /leads/client-lookup) matches loosely: part of a name, or any
 * phone number that merely contains the typed digits. When the match belongs to another
 * PIC, a caller must not learn its contact details unless they already had them, so each
 * channel stays masked unless the caller typed that exact value.
 */
const digitsOf = (value: string) => value.replace(/\D/g, '');
const dropLeadingOne = (d: string) => (d.length === 11 && d.startsWith('1') ? d.slice(1) : d);

export const sameEmail = (typed: string, stored?: string | null) =>
  !!stored && typed.includes('@') && typed.trim().toLowerCase() === stored.trim().toLowerCase();

export const samePhone = (typed: string, stored?: string | null) => {
  if (!stored) return false;
  const a = dropLeadingOne(digitsOf(typed));
  const b = dropLeadingOne(digitsOf(stored));
  return a.length >= 7 && a === b;
};

export const maskEmail = (email?: string | null) => (email ? email.replace(/(?<=.).(?=.*@)/g, '*') : '');
// Every digit except the last three, whatever the formatting ("+1 (555) 123-4567").
export const maskPhone = (phone?: string | null) => {
  if (!phone) return '';
  let keep = 3;
  return [...phone].reverse().map(ch => (/\d/.test(ch) ? (keep-- > 0 ? ch : '*') : ch)).reverse().join('');
};

export function maskLookupMatch<T extends { email?: string | null; phone?: string | null }>(typed: string, match: T): T {
  return {
    ...match,
    email: sameEmail(typed, match.email) ? match.email : maskEmail(match.email),
    phone: samePhone(typed, match.phone) ? match.phone : maskPhone(match.phone),
  };
}
