import assert from 'node:assert/strict';
import test from 'node:test';
import { DELIVERABILITY_OUTCOMES, findOutcome, matchKeys, parseValues } from './deliverability.rules';

test('a landline narrows to calls only instead of removing the contact', () => {
  assert.deepEqual(findOutcome('landline')?.effect, { kind: 'sms', value: 'Calls Only' });
  assert.deepEqual(findOutcome('sms_undeliverable')?.effect, { kind: 'sms', value: 'Calls Only' });
  assert.deepEqual(findOutcome('calls_prohibited')?.effect, { kind: 'sms', value: 'Text Only' });
});

test('hard failures and opt-outs remove; soft email failures only warn', () => {
  for (const key of ['invalid_number', 'opted_out', 'hard_bounce', 'recipient_not_found', 'invalid_format', 'unsubscribed', 'spam_complaint']) {
    assert.equal(findOutcome(key)?.effect.kind, 'remove', key);
  }
  for (const key of ['soft_bounce', 'mailbox_full', 'blocked']) {
    assert.deepEqual(findOutcome(key)?.effect, { kind: 'email', value: 'Warning' }, key);
  }
});

test('outcome keys are unique and phone outcomes never touch email deliverability', () => {
  const keys = DELIVERABILITY_OUTCOMES.map(o => o.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const o of DELIVERABILITY_OUTCOMES) {
    if (o.channel === 'phone') assert.notEqual(o.effect.kind, 'email', o.key);
    if (o.channel === 'email') assert.notEqual(o.effect.kind, 'sms', o.key);
  }
  assert.equal(findOutcome('nope'), undefined);
});

test('a phone matches with and without the leading country code', () => {
  assert.deepEqual(matchKeys('(612) 555-0182', 'phone'), ['6125550182', '16125550182']);
  assert.deepEqual(matchKeys('+1 612 555 0182', 'phone'), ['16125550182', '6125550182']);
  assert.deepEqual(matchKeys('12345', 'phone'), []);
});

test('emails match lower-cased; junk that could break the query is refused', () => {
  assert.deepEqual(matchKeys('  Ann@Acme.COM ', 'email'), ['ann@acme.com']);
  assert.deepEqual(matchKeys('not-an-email', 'email'), []);
  assert.deepEqual(matchKeys('a,b@c.d', 'email'), []);
  assert.deepEqual(matchKeys('a)@c.d', 'email'), []);
});

test('pasted text becomes unique, non-blank values', () => {
  assert.deepEqual(parseValues('a@b.c\r\n\n  a@b.c \nx@y.z'), ['a@b.c', 'x@y.z']);
});
