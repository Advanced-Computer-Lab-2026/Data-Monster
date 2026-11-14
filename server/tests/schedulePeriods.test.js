const test = require('node:test');
const assert = require('node:assert/strict');
const { MAX_PERIODS_PER_DAY, getDailyPeriodCounts, findOverLimitDays } = require('../utils/schedulePeriods');
const { WEEKLY_PERIODS, timetablePositionMap, slotAt } = require('../utils/timetableLayout');

function fixtures(numberOfPeriods) {
  const offerings = [];
  const entries = [];
  for (let index = 0; index < numberOfPeriods; index += 1) {
    const offeringId = `offering-${index}`;
    const slotId = `slot-${index}`;
    offerings.push({ _id: offeringId, slots: [{ _id: slotId, day: 'Monday', startTime: `${String(8 + index).padStart(2, '0')}:00`, endTime: `${String(9 + index).padStart(2, '0')}:00` }] });
    entries.push({ offering: offeringId, slot: slotId });
  }
  return { entries, offeringsById: new Map(offerings.map((offering) => [offering._id, offering])) };
}

test('six distinct periods in one day are allowed', () => {
  const { entries, offeringsById } = fixtures(MAX_PERIODS_PER_DAY);
  assert.equal(getDailyPeriodCounts(entries, offeringsById).get('Monday').size, MAX_PERIODS_PER_DAY);
  assert.deepEqual(findOverLimitDays(entries, offeringsById), []);
});

test('a seventh distinct period in one day is reported as over limit', () => {
  const { entries, offeringsById } = fixtures(MAX_PERIODS_PER_DAY + 1);
  assert.deepEqual(findOverLimitDays(entries, offeringsById), [{ day: 'Monday', count: MAX_PERIODS_PER_DAY + 1 }]);
});

test('matching time intervals count as one period', () => {
  const offeringsById = new Map([
    ['offering-a', { slots: [{ _id: 'slot-a', day: 'Tuesday', startTime: '09:00', endTime: '10:00' }] }],
    ['offering-b', { slots: [{ _id: 'slot-b', day: 'Tuesday', startTime: '09:00', endTime: '10:00' }] }]
  ]);
  const entries = [{ offering: 'offering-a', slot: 'slot-a' }, { offering: 'offering-b', slot: 'slot-b' }];
  assert.equal(getDailyPeriodCounts(entries, offeringsById).get('Tuesday').size, 1);
});

test('seed timetable positions fit within six periods per day for both groups', () => {
  const batches = [{ courseCodes: ['A', 'B', 'C'] }, { courseCodes: ['B', 'D'] }];
  const types = new Map([['A', ['lecture', 'tutorial']], ['B', ['lecture']], ['C', ['lecture', 'lab']], ['D', ['lecture']]]);
  const positions = timetablePositionMap(batches, types);
  for (const { courseCodes } of batches) {
    const slots = [];
    for (const code of courseCodes) {
      for (const [index, type] of types.get(code).entries()) {
        for (const group of ['1', '2']) slots.push(slotAt(positions.get(code) + index, group, code, type));
      }
    }
    for (const group of ['1', '2']) {
      const groupSlots = slots.filter((slot) => slot.groupNumber === group);
      assert.equal(groupSlots.length, courseCodes.reduce((sum, code) => sum + types.get(code).length, 0));
      for (let left = 0; left < groupSlots.length; left += 1) for (let right = left + 1; right < groupSlots.length; right += 1) {
        assert.equal(groupSlots[left].day === groupSlots[right].day && groupSlots[left].startTime < groupSlots[right].endTime && groupSlots[right].startTime < groupSlots[left].endTime, false);
      }
      const dayCounts = new Map();
      for (const slot of groupSlots) dayCounts.set(slot.day, (dayCounts.get(slot.day) || 0) + 1);
      assert.ok([...dayCounts.values()].every((count) => count <= MAX_PERIODS_PER_DAY));
    }
  }
  assert.equal(WEEKLY_PERIODS, 42);
});
