import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeLike, normalizeUsername, usernameProblem } from './usernames';
import { AttemptLimiter } from './attemptLimiter';

test('normalizeUsername trims and lowercases', () => {
  assert.equal(normalizeUsername('  Denrei.A '), 'denrei.a');
});

test('usernameProblem accepts ordinary usernames', () => {
  for (const ok of ['denrei', 'carl.gaa', 'ken_2', 'a-b', 'abc']) assert.equal(usernameProblem(ok), null, ok);
});

test('usernameProblem rejects bad usernames', () => {
  assert.match(usernameProblem('ab')!, /3 to 32/);
  assert.match(usernameProblem('x'.repeat(33))!, /3 to 32/);
  assert.match(usernameProblem('me@work')!, /@/);
  assert.match(usernameProblem('has space')!, /letters, numbers/);
  assert.match(usernameProblem('.dotfirst')!, /Start with/);
});

test('escapeLike neutralises LIKE wildcards', () => {
  assert.equal(escapeLike('a_b%c\\d'), 'a\\_b\\%c\\\\d');
  assert.equal(escapeLike('plain'), 'plain');
});

test('AttemptLimiter blocks after max attempts within the window and recovers after it', () => {
  const lim = new AttemptLimiter(3, 1000);
  const t = 10_000;
  lim.record('k', t); lim.record('k', t + 1);
  assert.equal(lim.blocked('k', t + 2), false);
  lim.record('k', t + 2);
  assert.equal(lim.blocked('k', t + 3), true);
  assert.equal(lim.blocked('other', t + 3), false);
  assert.equal(lim.blocked('k', t + 1003), false);
  lim.record('k', t + 1004); lim.clear('k');
  assert.equal(lim.blocked('k', t + 1005), false);
});
