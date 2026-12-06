import assert from 'node:assert/strict';
import test from 'node:test';
import { ownsRecord, statusFor, OwnershipError, STAGE_TABLES } from './ownership';

const MINE = '11111111-1111-1111-1111-111111111111';
const THEIRS = '22222222-2222-2222-2222-222222222222';

test('an admin may act on any record, including one with no PIC', () => {
  assert.equal(ownsRecord({ role: 'admin', picId: null }, THEIRS), true);
  assert.equal(ownsRecord({ role: 'admin', picId: MINE }, null), true);
});

test('a sales manager may act only on their own PIC\'s records', () => {
  assert.equal(ownsRecord({ role: 'sales_manager', picId: MINE }, MINE), true);
  assert.equal(ownsRecord({ role: 'sales_manager', picId: MINE }, THEIRS), false);
});

test('a caller with no PIC identity owns nothing -- not even unowned records', () => {
  // null === null must not pass as ownership.
  assert.equal(ownsRecord({ role: 'sales_manager', picId: null }, null), false);
  assert.equal(ownsRecord({ role: 'sales_manager', picId: undefined }, undefined), false);
  assert.equal(ownsRecord({ role: 'sales_manager', picId: '' }, ''), false);
});

test('a missing role is not treated as admin', () => {
  assert.equal(ownsRecord({ picId: MINE }, THEIRS), false);
  assert.equal(ownsRecord({ role: null, picId: MINE }, MINE), true);
});

test('ownership errors keep their status; anything else gets the fallback', () => {
  assert.equal(statusFor(new OwnershipError('x', 403)), 403);
  assert.equal(statusFor(new OwnershipError('x', 404)), 404);
  assert.equal(statusFor(new Error('x')), 400);
  assert.equal(statusFor(new Error('x'), 500), 500);
});

test('every removable stage maps to a table that carries pic_id', () => {
  assert.deepEqual(STAGE_TABLES, {
    prospect: 'prospect_clients',
    warm_lead: 'warm_leads',
    inquiry: 'inquiries',
    quotation: 'quotations',
  });
});
