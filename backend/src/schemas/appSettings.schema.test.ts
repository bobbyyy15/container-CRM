import assert from 'node:assert/strict';
import test from 'node:test';
import { APP_SETTING_SCHEMAS, DEFAULT_APP_SETTINGS, APP_SETTING_KEYS } from './appSettings.schema';

test('every default passes its own schema', () => {
  for (const key of APP_SETTING_KEYS) {
    assert.equal(APP_SETTING_SCHEMAS[key].safeParse(DEFAULT_APP_SETTINGS[key]).success, true, key);
  }
});

test('sign-up domains are lower-cased, de-duplicated and must look like domains', () => {
  const ok = APP_SETTING_SCHEMAS.signup.parse({ require_approval: true, allowed_domains: ['WaveContainers.com', 'wavecontainers.com'], default_role: 'sales_manager' });
  assert.deepEqual(ok.allowed_domains, ['wavecontainers.com']);
  assert.equal(APP_SETTING_SCHEMAS.signup.safeParse({ require_approval: false, allowed_domains: ['@wave.com'], default_role: 'sales_manager' }).success, false);
  // New accounts can never be made admins automatically.
  assert.equal(APP_SETTING_SCHEMAS.signup.safeParse({ require_approval: false, allowed_domains: [], default_role: 'admin' }).success, false);
});

test('the contract prefix is short, upper-case letters and digits', () => {
  const base = DEFAULT_APP_SETTINGS.documents;
  assert.equal(APP_SETTING_SCHEMAS.documents.parse({ ...base, contract_prefix: 'wc' }).contract_prefix, 'WC');
  assert.equal(APP_SETTING_SCHEMAS.documents.safeParse({ ...base, contract_prefix: 'CT-' }).success, false);
  assert.equal(APP_SETTING_SCHEMAS.documents.safeParse({ ...base, contract_prefix: 'TOOLONG' }).success, false);
  assert.equal(APP_SETTING_SCHEMAS.documents.safeParse({ ...base, quote_validity_days: 0 }).success, false);
});

test('reason lists drop duplicates and refuse blanks', () => {
  assert.deepEqual(APP_SETTING_SCHEMAS.reasons.parse({ removal: ['Bounced', 'Bounced'], loss: [] }).removal, ['Bounced']);
  assert.equal(APP_SETTING_SCHEMAS.reasons.safeParse({ removal: ['  '], loss: [] }).success, false);
});
