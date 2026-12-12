const test = require('node:test');
const assert = require('node:assert/strict');
const { timezone, localDateTime, hhmmMinutes, describeTime } = require('../utils/officeHoursTime');
const { datesForWeekday } = require('../utils/officeHourSchedule');

test('office-hour times use the configured university timezone', () => {
  const previous = process.env.UNIVERSITY_TIMEZONE;
  try {
    delete process.env.UNIVERSITY_TIMEZONE;
    assert.equal(timezone(), 'Africa/Cairo');
    assert.equal(localDateTime('2027-01-20', '10:30').toISOString(), '2027-01-20T08:30:00.000Z');
    assert.deepEqual(describeTime(new Date('2027-01-20T08:30:00.000Z'), new Date('2027-01-20T09:00:00.000Z')), {
      date: '2027-01-20', startTime: '10:30', endTime: '11:00'
    });
  } finally {
    if (previous === undefined) delete process.env.UNIVERSITY_TIMEZONE;
    else process.env.UNIVERSITY_TIMEZONE = previous;
  }
});

test('office-hour times honor a configured timezone and parse 24-hour times', () => {
  const previous = process.env.UNIVERSITY_TIMEZONE;
  try {
    process.env.UNIVERSITY_TIMEZONE = 'UTC';
    assert.equal(localDateTime('2027-01-20', '10:30').toISOString(), '2027-01-20T10:30:00.000Z');
    assert.equal(hhmmMinutes('13:45'), 825);
  } finally {
    if (previous === undefined) delete process.env.UNIVERSITY_TIMEZONE;
    else process.env.UNIVERSITY_TIMEZONE = previous;
  }
});

test('weekly availability creates upcoming weekday instances across a rolling 30-day horizon', () => {
  const mondays = datesForWeekday('2027-01-03', 'Monday');
  const sundays = datesForWeekday('2027-01-03', 'Sunday');
  assert.deepEqual(mondays, ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01']);
  assert.deepEqual(sundays, ['2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31']);
  assert.equal(mondays.at(-1) < '2027-02-02', true);
});
