import assert from 'node:assert/strict';
import test from 'node:test';
import { NO_PIC, customerListPic, reportPic } from './scopePic';

const MINE = '11111111-1111-1111-1111-111111111111';
const THEIRS = '22222222-2222-2222-2222-222222222222';

test('a sales manager only ever gets their own customers', () => {
  assert.equal(customerListPic('sales_manager', MINE), MINE);
  assert.equal(customerListPic('sales_manager', MINE, THEIRS), MINE, 'asking for another PIC is ignored');
  assert.equal(customerListPic('sales_manager', MINE, THEIRS, 'master'), MINE);
  assert.equal(customerListPic('sales_manager', null, THEIRS), null, 'no PIC means nothing, not everything');
});

test('admins and operations see every PIC and may filter to one', () => {
  assert.equal(customerListPic('admin', null), undefined);
  assert.equal(customerListPic('admin', MINE, THEIRS), THEIRS);
  assert.equal(customerListPic('operations', null, THEIRS), THEIRS);
  assert.equal(customerListPic('admin', MINE, undefined, 'personal'), MINE);
});

test('reports: admins see the organization, people without a PIC see nothing', () => {
  assert.equal(reportPic('admin', MINE), null);
  assert.equal(reportPic('sales_manager', MINE), MINE);
  assert.equal(reportPic('operations', null), NO_PIC);
  assert.equal(reportPic('procurement', null), NO_PIC);
});
