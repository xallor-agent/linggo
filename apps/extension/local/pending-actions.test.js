import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingJobActions } from './pending-actions.js';

test('pending job actions expose cancel for ready bridge jobs and confirm only for manual confirmation', () => {
  assert.deepEqual(pendingJobActions({ status: 'awaiting_confirmation' }), ['confirm', 'cancel']);
  assert.deepEqual(pendingJobActions({ status: 'ready' }), ['cancel']);
  for (const status of ['executing', 'drafted', 'published', 'failed', 'cancelled']) {
    assert.deepEqual(pendingJobActions({ status }), []);
  }
});
