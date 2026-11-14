import assert from 'node:assert/strict';
import test from 'node:test';
import { describeSlotChangeStatus } from './slotChangeStatus.js';

test('maps persisted request states to readable badge labels and styles', () => {
  assert.deepEqual(describeSlotChangeStatus('pending'), { label: 'Pending', className: 'is-pending' });
  assert.deepEqual(describeSlotChangeStatus('approved'), { label: 'Accepted', className: 'is-approved' });
  assert.deepEqual(describeSlotChangeStatus('withdrawn'), { label: 'Withdrawn', className: 'is-withdrawn' });
  assert.deepEqual(describeSlotChangeStatus('rejected'), { label: 'Rejected', className: 'is-rejected' });
});

test('keeps an unrecognized database status visible', () => {
  assert.deepEqual(describeSlotChangeStatus('requiresReview', 'Awaiting review'), { label: 'Awaiting review', className: 'is-requiresReview' });
});
