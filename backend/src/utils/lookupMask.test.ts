import assert from 'node:assert/strict';
import test from 'node:test';
import { maskLookupMatch } from './lookupMask';

const match = { email: 'Jane.Doe@acme.com', phone: '+1 (555) 123-4567', company_name: 'Acme' };

test('reveals only the channel the caller typed exactly', () => {
  const byEmail = maskLookupMatch(' jane.doe@ACME.com ', match);
  assert.equal(byEmail.email, 'Jane.Doe@acme.com');
  assert.ok(!byEmail.phone.includes('123'));

  const byPhone = maskLookupMatch('555-123-4567', match);
  assert.equal(byPhone.phone, match.phone);
  assert.notEqual(byPhone.email, match.email);
});

test('masks both when the typed digits are only part of the number', () => {
  const partial = maskLookupMatch('1234567', match);
  assert.match(partial.phone, /\*/);
  assert.match(partial.email, /\*/);
});

test('masks both for a name search and keeps other fields', () => {
  const byName = maskLookupMatch('acme', match);
  assert.equal(byName.email, 'J*******@acme.com');
  assert.match(byName.phone, /\*/);
  assert.equal(byName.company_name, 'Acme');
});
