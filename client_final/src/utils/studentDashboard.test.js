import assert from 'node:assert/strict';
import test from 'node:test';
import { getNotificationDueDate, getNotificationType, getUnreadNotificationCount, getUpcomingClasses, normalizeSemesterText, notificationNeedsAction, relativeTime, studyGroupLabel } from './studentDashboard.js';

const slot = (day, startTime, extra = {}) => ({ courseCode: 'CSEN 502', courseName: 'Theory of Computation', slot: { day, startTime, room: 'D7.122', ...extra } });

test('returns the next three classes with days relative to the current date', () => {
  const now = new Date(2026, 10, 25, 9, 0); // Wednesday
  const result = getUpcomingClasses([
    slot('Wednesday', '08:15'),
    slot('Thursday', '10:00'),
    slot('Saturday', '08:15'),
    slot('Sunday', '08:15'),
  ], now);
  assert.deepEqual(result.map(({ day, daysAhead }) => [day, daysAhead]), [['Thursday', 1], ['Saturday', 3], ['Sunday', 4]]);
});

test('rolls an earlier class today into next week and ignores invalid times', () => {
  const now = new Date(2026, 10, 25, 9, 0);
  const result = getUpcomingClasses([slot('Wednesday', '08:15'), slot('Thursday', '25:99')], now);
  assert.deepEqual(result.map(({ day, daysAhead }) => [day, daysAhead]), [['Wednesday', 7]]);
});

test('uses relative time labels for past notifications', () => {
  const now = new Date('2026-11-25T12:00:00');
  assert.equal(relativeTime(new Date('2026-11-23T12:00:00'), now), '2 days ago');
  assert.equal(relativeTime(new Date('2026-10-22T12:00:00'), now), '1 month ago');
});

test('classifies notifications and exposes a due date only when one is present', () => {
  assert.deepEqual(getNotificationType({ title: 'Schedule swap request open' }), { key: 'request', label: 'Request' });
  assert.deepEqual(getNotificationType({ title: 'Tuition payment reminder' }), { key: 'service', label: 'Service' });
  assert.deepEqual(getNotificationType({ title: 'Grade posted' }), { key: 'academic', label: 'Academic' });
  assert.equal(getNotificationDueDate({ deadline: '2026-12-01T00:00:00Z' }), '2026-12-01T00:00:00Z');
  assert.equal(getNotificationDueDate({ title: 'Schedule updated' }), null);
});

test('groups only open work and future deadlines as needing action', () => {
  const now = new Date('2026-11-25T12:00:00Z');
  assert.equal(notificationNeedsAction({ title: 'Schedule swap request open' }, now), true);
  assert.equal(notificationNeedsAction({ title: 'Schedule swap completed' }, now), false);
  assert.equal(notificationNeedsAction({ title: 'Schedule swap completed', deadline: '2026-12-01T00:00:00Z' }, now), false);
  assert.equal(notificationNeedsAction({ title: 'Course selection', deadline: '2026-12-01T00:00:00Z' }, now), true);
  assert.equal(notificationNeedsAction({ title: 'Course selection', deadline: '2026-10-01T00:00:00Z' }, now), false);
});

test('unread count is derived from the notification list used by the badge', () => {
  const notificationList = [{ isRead: false }, { isRead: true }, { isRead: false }];
  assert.equal(getUnreadNotificationCount(notificationList), 2);
  assert.equal(notificationList.filter((notification) => !notification.isRead).length, getUnreadNotificationCount(notificationList));
});

test('normalizes semester wording and removes the duplicated semester prefix from study groups', () => {
  assert.equal(normalizeSemesterText('5th Semester - Group 2'), 'Semester 5 - Group 2');
  assert.equal(studyGroupLabel('5th Semester - Group 2'), 'Group 2');
});
