import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPendingInvite, hasOpenedLink, hasPasswordSignIn } from './invites';

const email = [{ provider: 'email' }] as any;

test('an invite that was never opened is pending', () => {
  assert.equal(isPendingInvite({ invited_at: '2026-12-11T00:00:00Z', user_metadata: {}, identities: email, app_metadata: {} } as any), true);
});

test('opening the link without setting a password keeps the invite pending', () => {
  const user = { invited_at: '2026-12-11T00:00:00Z', user_metadata: { invited_by: 'Admin' }, identities: email,
    email_confirmed_at: '2026-12-11T01:00:00Z', last_sign_in_at: '2026-12-11T01:00:00Z' };
  assert.equal(isPendingInvite(user), true);
  assert.equal(hasOpenedLink(user), true);
});

test('setting a password accepts the invite', () => {
  assert.equal(isPendingInvite({ invited_at: '2026-12-11T00:00:00Z', user_metadata: { password_set: true }, identities: email }), false);
});

test('signing in with Google accepts the invite', () => {
  assert.equal(isPendingInvite({ invited_at: '2026-12-11T00:00:00Z', user_metadata: {}, identities: [...email, { provider: 'google' }] as any }), false);
});

test('signing in with Google accepts the invite even when identities are missing (listUsers)', () => {
  // Supabase's listUsers leaves identities out; app_metadata.providers still says google.
  assert.equal(isPendingInvite({ invited_at: '2026-12-11T00:00:00Z', user_metadata: {}, identities: undefined, app_metadata: { providers: ['google'] } } as any), false);
});

test('an email-only invite stays pending when identities are missing', () => {
  assert.equal(isPendingInvite({ invited_at: '2026-12-11T00:00:00Z', user_metadata: {}, identities: undefined, app_metadata: { providers: ['email'] } } as any), true);
});

test('people who signed up themselves are never pending invites', () => {
  assert.equal(isPendingInvite({ invited_at: undefined, user_metadata: {}, identities: email }), false);
});

test('an unopened invite has not been opened', () => {
  assert.equal(hasOpenedLink({ email_confirmed_at: undefined, last_sign_in_at: undefined }), false);
});

test('who counts as having a password', () => {
  const base = { identities: undefined } as any;
  assert.equal(hasPasswordSignIn({ ...base, invited_at: undefined, user_metadata: {}, app_metadata: { providers: ['email'] } }), true, 'registered with a password');
  assert.equal(hasPasswordSignIn({ ...base, invited_at: 'x', user_metadata: {}, app_metadata: { providers: ['email'] } }), false, 'invited, never set one');
  assert.equal(hasPasswordSignIn({ ...base, invited_at: 'x', user_metadata: { password_set: true }, app_metadata: { providers: ['email'] } }), true, 'invited, set one');
  assert.equal(hasPasswordSignIn({ ...base, invited_at: 'x', user_metadata: {}, app_metadata: { providers: ['google'] } }), false, 'Google only');
  assert.equal(hasPasswordSignIn({ ...base, invited_at: 'x', user_metadata: { password_set: true }, app_metadata: { providers: ['google'] } }), true, 'Google, then added a password');
});
