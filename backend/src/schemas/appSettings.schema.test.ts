import assert from 'node:assert/strict';
import test from 'node:test';
import { APP_SETTING_SCHEMAS, DEFAULT_APP_SETTINGS, APP_SETTING_KEYS } from './appSettings.schema';

test('every default passes its own schema', () => {
  for (const key of APP_SETTING_KEYS) {
    assert.equal(APP_SETTING_SCHEMAS[key].safeParse(DEFAULT_APP_SETTINGS[key]).success, true, key);
  }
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
