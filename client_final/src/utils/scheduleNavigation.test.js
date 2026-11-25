import assert from 'node:assert/strict';
import test from 'node:test';
import { getScheduleNavigationItems } from './scheduleNavigation.js';

test('advising students receive their schedule, slot-change and preferences pages', () => {
  assert.deepEqual(getScheduleNavigationItems('advisingStudent').map(([key]) => key), [
    'schedules', 'registered-courses', 'slot-changes', 'preferences',
  ]);
});

test('other roles receive only scheduling pages their role can access', () => {
  assert.deepEqual(getScheduleNavigationItems('normalStudent').map(([key]) => key), ['schedules', 'registered-courses', 'schedule-swap']);
  assert.deepEqual(getScheduleNavigationItems('advisor').map(([key]) => key), ['schedules', 'registered-courses', 'slot-change-requests']);
  assert.deepEqual(getScheduleNavigationItems('coordinator').map(([key]) => key), ['schedules', 'registered-courses', 'slot-change-requests']);
  assert.deepEqual(getScheduleNavigationItems('administrator').map(([key]) => key), ['schedules', 'registered-courses']);
  assert.deepEqual(getScheduleNavigationItems('unknown'), []);
});
