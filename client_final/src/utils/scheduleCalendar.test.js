import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWeeklyScheduleRows, scheduleReviewLabel } from './scheduleCalendar.js';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday'];
const periods = [
  ['08:15', '09:45'], ['10:00', '11:30'], ['11:45', '13:15'],
  ['13:45', '15:15'], ['15:45', '17:15']
];
const entry = (day, startTime, endTime = periods.find(([start]) => start === startTime)?.[1] || '10:00') => ({ slot: { day, startTime, endTime } });

test('keeps five period rows and places sessions in their matching time columns', () => {
  const result = buildWeeklyScheduleRows([entry('Monday', '08:15'), entry('Monday', '13:45'), entry('Thursday', '11:45')], days);
  assert.equal(result.rowCount, 5);
  assert.equal(result.byDay.Monday.length, 5);
  assert.equal(result.byDay.Monday[0].slot.startTime, '08:15');
  assert.equal(result.byDay.Monday[3].slot.startTime, '13:45');
  assert.equal(result.byDay.Monday[1], null);
  assert.equal(result.byDay.Thursday[2].slot.startTime, '11:45');
});

test('keeps only the five supported periods and omits Friday from the visible week', () => {
  const entries = [...periods.map(([start, end]) => entry('Tuesday', start, end)), entry('Tuesday', '17:30', '18:30'), entry('Friday', '08:15')];
  const result = buildWeeklyScheduleRows(entries, days);
  assert.equal(result.rowCount, 5);
  assert.deepEqual(result.byDay.Tuesday.map((item) => item?.slot.startTime), periods.map(([start]) => start));
  assert.equal(Object.hasOwn(result.byDay, 'Friday'), false);
});

test('places legacy times into available columns without expanding the five-period limit', () => {
  const result = buildWeeklyScheduleRows([entry('Saturday', '09:00'), entry('Saturday', '12:00')], days);
  assert.equal(result.rowCount, 5);
  assert.deepEqual(result.byDay.Saturday.filter(Boolean).map(({ slot }) => slot.startTime), ['09:00', '12:00']);
});

test('formats the persisted review status for display', () => {
  assert.equal(scheduleReviewLabel('readyForStudentReview'), 'Ready for Student Review');
  assert.equal(scheduleReviewLabel('processed'), 'Processed');
});
