/**
 * What a deliverability outcome does to a contact.
 *
 * The Deliverability screen used to send every pasted number or email to the removed
 * list, whatever had actually happened -- a landline was suppressed from calls as well as
 * texts, and a full mailbox lost the contact for good. These are the spec's mappings:
 * an outcome either removes the identity (suppression list), or narrows a prospect's SMS
 * deliverability, or flags its email deliverability with a warning.
 */

export type DeliverabilityChannel = 'phone' | 'email';

export type DeliverabilityEffect =
  | { kind: 'remove' }
  | { kind: 'sms'; value: 'Calls Only' | 'Text Only' | 'Call/Text' }
  | { kind: 'email'; value: 'Warning' };

export type DeliverabilityOutcome = {
  key: string;
  label: string;
  channel: DeliverabilityChannel;
  effect: DeliverabilityEffect;
};

export const DELIVERABILITY_OUTCOMES: DeliverabilityOutcome[] = [
  { key: 'landline',              label: 'Landline',                         channel: 'phone', effect: { kind: 'sms', value: 'Calls Only' } },
  { key: 'sms_undeliverable',     label: 'SMS undeliverable, calls work',    channel: 'phone', effect: { kind: 'sms', value: 'Calls Only' } },
  { key: 'calls_prohibited',      label: 'Text works, calls prohibited',     channel: 'phone', effect: { kind: 'sms', value: 'Text Only' } },
  { key: 'call_and_sms_work',     label: 'Calls and SMS work',               channel: 'phone', effect: { kind: 'sms', value: 'Call/Text' } },
  { key: 'invalid_number',        label: 'Invalid / disconnected / wrong number', channel: 'phone', effect: { kind: 'remove' } },
  { key: 'opted_out',             label: 'Opted out',                        channel: 'phone', effect: { kind: 'remove' } },
  { key: 'hard_bounce',           label: 'Hard bounce',                      channel: 'email', effect: { kind: 'remove' } },
  { key: 'recipient_not_found',   label: 'Recipient not found',              channel: 'email', effect: { kind: 'remove' } },
  { key: 'invalid_format',        label: 'Invalid format',                   channel: 'email', effect: { kind: 'remove' } },
  { key: 'unsubscribed',          label: 'Unsubscribed',                     channel: 'email', effect: { kind: 'remove' } },
  { key: 'spam_complaint',        label: 'Spam complaint',                   channel: 'email', effect: { kind: 'remove' } },
  { key: 'soft_bounce',           label: 'Soft bounce',                      channel: 'email', effect: { kind: 'email', value: 'Warning' } },
  { key: 'mailbox_full',          label: 'Mailbox full',                     channel: 'email', effect: { kind: 'email', value: 'Warning' } },
  { key: 'blocked',               label: 'Blocked',                          channel: 'email', effect: { kind: 'email', value: 'Warning' } },
];

export const findOutcome = (key: string): DeliverabilityOutcome | undefined =>
  DELIVERABILITY_OUTCOMES.find(o => o.key === key);

/**
 * The normalised forms a pasted value can be stored under. Phones are stored as bare
 * digits, sometimes with the leading country code 1 and sometimes without, so both are
 * tried. Returns [] for a value that cannot be the channel's kind.
 */
export const matchKeys = (raw: string, channel: DeliverabilityChannel): string[] => {
  const value = raw.trim();
  if (!value) return [];
  if (channel === 'email') {
    const email = value.toLowerCase();
    return /^[^\s@,()"]+@[^\s@,()"]+$/.test(email) ? [email] : [];
  }
  const digits = value.replace(/\D/g, '');
  if (digits.length === 10) return [digits, `1${digits}`];
  if (digits.length === 11 && digits.startsWith('1')) return [digits, digits.slice(1)];
  return digits.length >= 7 ? [digits] : [];
};

/** One value per non-blank line, de-duplicated, first 1,000 kept. */
export const parseValues = (text: string): string[] =>
  [...new Set(text.split(/\r?\n/).map(line => line.trim()).filter(Boolean))].slice(0, 1000);
