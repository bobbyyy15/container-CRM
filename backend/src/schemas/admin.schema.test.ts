import assert from 'node:assert/strict';
import test from 'node:test';
import { InviteUserSchema, PicGrantSchema, TransferPicSchema, UpdateUserSchema } from './admin.schema';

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

test('an access grant names who gets access and to which PIC, view-only by default', () => {
  const parsed = PicGrantSchema.parse({ granteeProfileId: id, picId: id });
  assert.equal(parsed.canEdit, false);
  assert.equal(PicGrantSchema.safeParse({ granteeProfileId: id }).success, false);
  assert.equal(PicGrantSchema.safeParse({ granteeProfileId: 'ken', picId: id }).success, false);
});

test('an access grant end date is a timestamp or null', () => {
  assert.equal(PicGrantSchema.safeParse({ granteeProfileId: id, picId: id, expiresAt: '2026-12-31T15:59:59.999Z' }).success, true);
  assert.equal(PicGrantSchema.safeParse({ granteeProfileId: id, picId: id, expiresAt: '2026-12-31T23:59:59+08:00' }).success, true);
  assert.equal(PicGrantSchema.safeParse({ granteeProfileId: id, picId: id, expiresAt: null }).success, true);
  assert.equal(PicGrantSchema.safeParse({ granteeProfileId: id, picId: id, expiresAt: 'next week' }).success, false);
});

test('an invite normalises the email and defaults the name', () => {
  const parsed = InviteUserSchema.parse({ email: '  Ken@WaveContainers.com ', role: 'sales_manager' });
  assert.deepEqual(parsed, { email: 'ken@wavecontainers.com', fullName: '', role: 'sales_manager' });
});

test('an invite accepts every role, including admin', () => {
  for (const role of ['admin', 'sales_manager', 'procurement', 'operations']) {
    assert.equal(InviteUserSchema.parse({ email: 'a@b.co', role }).role, role);
  }
});

test('an invite rejects a bad email or an unknown role', () => {
  assert.equal(InviteUserSchema.safeParse({ email: 'not-an-email', role: 'admin' }).success, false);
  assert.equal(InviteUserSchema.safeParse({ email: 'a@b.co', role: 'owner' }).success, false);
  assert.equal(InviteUserSchema.safeParse({ email: 'a@b.co' }).success, false);
});
