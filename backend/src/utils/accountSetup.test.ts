import assert from 'node:assert/strict';
import test from 'node:test';
import { accountSetupMessage, looksUnset, missingSetup, sessionIdFromToken } from './accountSetup';

test('names that sign-up filled in count as not set', () => {
  assert.equal(looksUnset({ full_name: '', email: 'ana@x.com' }), true);
  assert.equal(looksUnset({ full_name: 'ana', email: 'ana@x.com' }), true);
  assert.equal(looksUnset({ full_name: 'carl.gaa', username: 'carl.gaa' }), true);
  assert.equal(looksUnset({ full_name: 'Carl', email: 'c@x.com' }), true, 'a single word is not a full name');
  assert.equal(looksUnset({ full_name: 'Carl Gaa', email: 'carl@x.com' }), false);
});

test('the message lists only what is missing', () => {
  const blank = { email: 'ana@x.com', full_name: 'ana' };
  assert.deepEqual(missingSetup(blank), ['a profile picture', 'your full legal name', 'a phone number']);
  assert.match(accountSetupMessage(blank), /^Add a profile picture, your full legal name and a phone number, then choose/);

  const done = { email: 'ana@x.com', full_name: 'Ana Cruz', avatar_path: 'u/a.webp', phone: '+63 917 000 0000' };
  assert.deepEqual(missingSetup(done), []);
  assert.match(accountSetupMessage(done), /^Choose your theme/);

  assert.match(accountSetupMessage({ ...done, phone: ' ' }), /^Add a phone number, then choose/);
});

test('reads the session id from an access token', () => {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const id = '0f8c7a3e-1b2d-4c5e-9f00-112233445566';
  assert.equal(sessionIdFromToken(`${part({ alg: 'HS256' })}.${part({ session_id: id })}.sig`), id);
  assert.equal(sessionIdFromToken(`${part({})}.${part({ session_id: 'nope' })}.sig`), null);
  assert.equal(sessionIdFromToken('garbage'), null);
  assert.equal(sessionIdFromToken(undefined), null);
});
