import assert from 'node:assert/strict';
import test from 'node:test';
import { TransferPicSchema, UpdateUserSchema } from './admin.schema';

const id = '123e4567-e89b-12d3-a456-426614174000';

test('PIC transfer needs a target user id and a supported mode', () => {
  assert.equal(TransferPicSchema.safeParse({ targetProfileId: id, mode: 'merge' }).success, true);
  assert.equal(TransferPicSchema.safeParse({ targetProfileId: id, mode: 'relink' }).success, true);
  assert.equal(TransferPicSchema.safeParse({ targetProfileId: id, mode: 'delete' }).success, false);
  assert.equal(TransferPicSchema.safeParse({ targetProfileId: 'bob', mode: 'merge' }).success, false);
  assert.equal(TransferPicSchema.safeParse({ mode: 'merge' }).success, false);
});

test('a merge keeps one copy of each duplicate unless asked to keep both', () => {
  assert.equal(TransferPicSchema.parse({ targetProfileId: id, mode: 'merge' }).keepDuplicates, false);
  assert.equal(TransferPicSchema.parse({ targetProfileId: id, mode: 'merge', keepDuplicates: true }).keepDuplicates, true);
  assert.equal(TransferPicSchema.safeParse({ targetProfileId: id, mode: 'merge', keepDuplicates: 'yes' }).success, false);
});

test('user updates need a role or a status', () => {
  assert.equal(UpdateUserSchema.safeParse({}).success, false);
  assert.equal(UpdateUserSchema.safeParse({ status: 'inactive' }).success, true);
});
