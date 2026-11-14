import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWeeklyScheduleRows, scheduleReviewLabel } from './scheduleCalendar.js';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const entry = (day, startTime, endTime = '10:00') => ({ slot: { day, startTime, endTime } });

test('keeps an empty week and a sparse week at six period rows', () => {
  assert.equal(buildWeeklyScheduleRows([], days).rowCount, 6);
  const sparse = buildWeeklyScheduleRows([entry('Monday', '09:00'), entry('Thursday', '11:00')], days);
  assert.equal(sparse.rowCount, 6);
  assert.equal(sparse.byDay.Monday.length, 1);
  assert.equal(sparse.byDay.Thursday.length, 1);
});

test('lays out six periods on a busy day and sorts them by start time', () => {
  const entries = ['13:00', '08:00', '11:00', '09:00', '12:00', '10:00'].map((time) => entry('Tuesday', time));
  const result = buildWeeklyScheduleRows(entries, days);
  assert.equal(result.rowCount, 6);
  assert.deepEqual(result.byDay.Tuesday.map(({ slot }) => slot.startTime), ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00']);
});

test('retains legacy over-limit schedules without hiding entries', () => {
  const result = buildWeeklyScheduleRows(Array.from({ length: 7 }, (_, index) => entry('Friday', `${String(index + 8).padStart(2, '0')}:00`)), days);
  assert.equal(result.rowCount, 7);
  assert.equal(result.byDay.Friday.length, 7);
});

test('formats the persisted review status for display', () => {
  assert.equal(scheduleReviewLabel('readyForStudentReview'), 'Ready for Student Review');
  assert.equal(scheduleReviewLabel('processed'), 'Processed');
});
