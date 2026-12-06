import assert from 'node:assert/strict';
import test from 'node:test';
import { ID_HEADER, SHEET_FIELDS, parseSheet, planSync, toImportRow, toSheetValues, type FieldValues } from './sheet-sync.rules';

const header = [ID_HEADER, ...SHEET_FIELDS.map(f => f.header)];
const rowOf = (id: string, values: FieldValues) => [id, ...SHEET_FIELDS.map(f => values[f.field] ?? '')];
const acme: FieldValues = { company: 'Acme', contact: 'Jo Smith', phone: '(206) 555-0101', cat: 'Proceed', city: 'Seattle' };

test('the sheet written out reads back as the same values', () => {
  const values = toSheetValues([{ id: 'p1', values: acme }]);
  const rows = parseSheet(values);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'p1');
  assert.equal(rows[0].row, 2);
  assert.equal(rows[0].values.company, 'Acme');
  assert.equal(rows[0].values.industry, '');
});

test('columns are found by header, so a reordered sheet still reads', () => {
  const rows = parseSheet([['City', 'company', 'crm id'], ['Tacoma', 'Acme', 'p1']]);
  assert.deepEqual(rows[0], { row: 2, id: 'p1', values: { company: 'Acme', city: 'Tacoma' } });
});

test('a sheet without the CRM ID column is refused', () => {
  assert.throws(() => parseSheet([['Company'], ['Acme']]), /CRM ID/);
});

test('blank rows are skipped but keep later row numbers true', () => {
  const rows = parseSheet([header, rowOf('', {}), rowOf('p1', acme)]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].row, 3);
});

test('a cell changed only in the sheet is written to the CRM', () => {
  const crm = new Map([['p1', acme]]);
  const plan = planSync(crm, parseSheet([header, rowOf('p1', { ...acme, city: 'Tacoma' })]), { p1: acme });
  assert.deepEqual(plan.updates, [{ id: 'p1', row: 2, fields: { city: 'Tacoma' } }]);
  assert.equal(plan.conflicts.length, 0);
});

test('a cell changed only in the CRM is left for the write-back, not reported', () => {
  const crm = new Map([['p1', { ...acme, city: 'Spokane' }]]);
  const plan = planSync(crm, parseSheet([header, rowOf('p1', acme)]), { p1: acme });
  assert.equal(plan.updates.length, 0);
  assert.equal(plan.conflicts.length, 0);
});

test('a cell changed on both sides to different values is a conflict the CRM wins', () => {
  const crm = new Map([['p1', { ...acme, city: 'Spokane' }]]);
  const plan = planSync(crm, parseSheet([header, rowOf('p1', { ...acme, city: 'Tacoma' })]), { p1: acme });
  assert.equal(plan.updates.length, 0);
  assert.deepEqual(plan.conflicts, [{ row: 2, id: 'p1', field: 'city', crm: 'Spokane', sheet: 'Tacoma' }]);
});

test('both sides changed to the same value is no change at all', () => {
  const crm = new Map([['p1', { ...acme, city: 'Tacoma' }]]);
  const plan = planSync(crm, parseSheet([header, rowOf('p1', { ...acme, city: 'Tacoma' })]), { p1: acme });
  assert.equal(plan.updates.length + plan.conflicts.length, 0);
});

test('a cleared cell in the sheet is a change, not a blank to ignore', () => {
  const crm = new Map([['p1', acme]]);
  const plan = planSync(crm, parseSheet([header, rowOf('p1', { ...acme, city: '' })]), { p1: acme });
  assert.deepEqual(plan.updates[0].fields, { city: '' });
});

test('with no snapshot for a prospect, any difference is a conflict', () => {
  const crm = new Map([['p1', acme]]);
  const plan = planSync(crm, parseSheet([header, rowOf('p1', { ...acme, city: 'Tacoma' })]), {});
  assert.equal(plan.updates.length, 0);
  assert.equal(plan.conflicts.length, 1);
});

test('new, unknown, repeated and missing rows are each sorted out', () => {
  const crm = new Map([['p1', acme], ['p2', { company: 'Beta' }]]);
  const plan = planSync(crm, parseSheet([
    header,
    rowOf('p1', acme),
    rowOf('', { company: 'New Co', phone: '555' }),
    rowOf('', { city: 'No company' }),
    rowOf('gone', { company: 'Old' }),
    rowOf('p1', { ...acme, city: 'Copy' }),
  ]), { p1: acme });
  assert.deepEqual(plan.newRows.map(r => r.row), [3]);
  assert.deepEqual(plan.unknownRows, [{ row: 5, id: 'gone' }]);
  assert.deepEqual(plan.duplicateRows, [{ row: 6, id: 'p1', firstRow: 2 }]);
  assert.equal(plan.missingFromSheet, 1);
  assert.equal(plan.updates.length, 0);
});

test('a removed column has no say over its field', () => {
  const crm = new Map([['p1', acme]]);
  const plan = planSync(crm, parseSheet([[ID_HEADER, 'Company'], ['p1', 'Acme']]), { p1: acme });
  assert.equal(plan.updates.length + plan.conflicts.length, 0);
});

test('sheet values map to the import column names', () => {
  assert.deepEqual(toImportRow({ company: 'Acme', phone: '555', cat: 'Proceed' }), {
    company_name: 'Acme', contact_number_direct: '555', category: 'Proceed',
  });
});
