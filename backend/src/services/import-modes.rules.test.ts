import assert from 'node:assert/strict';
import test from 'node:test';
import { contactMatchKeys, historyEntries, planRowChanges, rowMatchKeys } from './import-modes.rules';

const current = {
  company: 'Acme Containers', contact: 'Jo Smith', phone: '(206) 555-0101', phone2: '',
  emailAddr: 'jo@acme.com', email2: '', country: 'US', state: 'WA', city: 'Seattle',
  address: '', industry: '', territory: 'WA, OR', cat: 'Proceed', sms: 'Call/Text', email: 'Available',
};

const fields = (plan: ReturnType<typeof planRowChanges>) => plan.changes.map(c => c.field).sort();

test('a sheet row and a contact match on email in either slot and phone digits', () => {
  const row = rowMatchKeys({ email_2: ' JO@Acme.com ', contact_number_direct: '+1 206-555-0101' });
  assert.deepEqual([...row].sort(), ['e:jo@acme.com', 'p:12065550101']);
  const contact = contactMatchKeys({ email_active: 'jo@acme.com', phone_direct: '(206) 555-0101' });
  assert.deepEqual([...contact].sort(), ['e:jo@acme.com', 'p:2065550101']);
});

test('update_matching overwrites what the sheet fills in and leaves blanks alone', () => {
  const plan = planRowChanges({ company_name: 'acme containers', industry: 'Storage', city: 'Tacoma', address: '' }, current, 'update_matching');
  assert.deepEqual(fields(plan), ['city', 'industry']);
});

test('replace_existing empties a field the sheet leaves blank, but never the required ones', () => {
  const plan = planRowChanges({ company_name: '', category: '', city: 'Seattle', state_province: 'WA', country: 'US', contact_person: 'Jo Smith',
    contact_number_direct: '206 555 0101', email_active: 'jo@acme.com', sms_deliverability: 'Call/Text', email_deliverability: 'Available' }, current, 'replace_existing');
  assert.deepEqual(fields(plan), ['territory']);
  assert.equal(plan.changes[0].value, null);
});

test('fill_empty only writes into fields that are empty on the record', () => {
  const plan = planRowChanges({ city: 'Tacoma', industry: 'Storage', email_2: 'ops@acme.com' }, current, 'fill_empty');
  assert.deepEqual(fields(plan), ['email2', 'industry']);
});

test('fixed-list values are matched case-insensitively and anything else is ignored', () => {
  const plan = planRowChanges({ sms_deliverability: 'text only', email_deliverability: 'maybe' }, current, 'update_matching');
  assert.deepEqual(plan.changes, [{ field: 'sms', value: 'Text Only', previous: 'Call/Text' }]);
  assert.equal(plan.ignored.length, 1);
  assert.equal(plan.ignored[0].field, 'email');
});

test('an email without @ is ignored rather than written', () => {
  const plan = planRowChanges({ email_2: 'not-an-email' }, current, 'update_matching');
  assert.equal(plan.changes.length, 0);
  assert.equal(plan.ignored[0].reason, 'not an email address');
});

test('import history counts every row but stores only the ones worth reviewing', () => {
  const sheet = [{ company_name: 'A' }, { company_name: 'B' }, { company_name: 'C' }, { company_name: 'D' }];
  const { rows, counts } = historyEntries([
    { row: 501, outcome: 'updated', detail: 'Phone.', prospectId: 'p1' },
    { row: 502, outcome: 'unchanged', detail: 'Already up to date.', prospectId: 'p2' },
    { row: 503, outcome: 'unmatched', detail: 'No prospect in this list has that email or phone' },
    { row: 504, outcome: 'conflict', detail: '' },
  ], sheet);

  assert.deepEqual(counts, { total: 4, updated: 1, unchanged: 1, unmatched: 1, conflict: 1, skipped: 0, error: 0 });
  assert.deepEqual(rows.map(r => [r.row_number, r.status]), [[501, 'updated'], [503, 'unmatched'], [504, 'conflict']]);
  // Each stored row keeps its own sheet data and sheet row number, even after an offset chunk.
  assert.deepEqual(rows[1].raw_data, { company_name: 'C' });
  assert.equal(rows[0].prospect_id, 'p1');
  assert.equal(rows[1].prospect_id, null);
  // An empty detail is stored as no reason, not an empty string.
  assert.equal(rows[2].reason, null);
});
