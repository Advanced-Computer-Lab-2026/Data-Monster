const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { normalizeRoomCode, normalizeExistingRoomCode } = require('../utils/roomCode');
const CourseOffering = require('../models/CourseOffering');
const { roomCodeForKey, seedRoomCode, slotAt } = require('../utils/timetableLayout');

test('accepts the documented room code examples and normalizes case/outer spaces', () => {
  for (const room of ['A1.105', 'B3.214', 'C7.212', 'D2.308']) assert.equal(normalizeRoomCode(room), room);
  assert.equal(normalizeRoomCode(' c7.212 '), 'C7.212');
});

test('rejects unsupported buildings and malformed branch/floor/room parts', () => {
  for (const room of ['E1.105', 'F-CSEN502-1-lecture', 'A.105', 'A11.105', 'A1.12', 'A1.1234', 'A1-105', '', null]) {
    assert.equal(normalizeRoomCode(room), null, `Expected ${String(room)} to be rejected`);
  }
});

test('normalizes only legacy separators that preserve the same room digits', () => {
  assert.equal(normalizeExistingRoomCode('C7-212'), 'C7.212');
  assert.equal(normalizeExistingRoomCode('c7 212'), 'C7.212');
  assert.equal(normalizeExistingRoomCode('F-CSEN502-1-lecture'), null);
});

test('CourseOffering validates new room values and uppercases valid codes', () => {
  const base = { course: new mongoose.Types.ObjectId(), term: new mongoose.Types.ObjectId(), slots: [{ type: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:00', endTime: '09:00', maximumCapacity: 20 }] };
  const valid = new CourseOffering({ ...base, slots: [{ ...base.slots[0], room: 'c7.212' }] });
  assert.equal(valid.slots[0].room, 'C7.212');
  assert.equal(valid.validateSync(), undefined);

  const invalid = new CourseOffering({ ...base, slots: [{ ...base.slots[0], room: 'F-CSEN502-1-lecture' }] });
  assert.ok(invalid.validateSync().errors['slots.0.room']);
});

test('legacy room values remain loadable until the room migration is mapped', () => {
  const offering = CourseOffering.hydrate({
    _id: new mongoose.Types.ObjectId(),
    course: new mongoose.Types.ObjectId(),
    term: new mongoose.Types.ObjectId(),
    slots: [{ _id: new mongoose.Types.ObjectId(), type: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:00', endTime: '09:00', room: 'F-CSEN502-1-lecture', maximumCapacity: 20 }],
  });
  offering.published = true;
  assert.equal(offering.validateSync(), undefined);
  assert.equal(offering.slots[0].room, 'F-CSEN502-1-lecture');
});

test('schedule seed rooms use deterministic supported room codes', () => {
  const room = roomCodeForKey('CSEN 502|1|lecture');
  assert.match(room, /^[A-D]\d\.\d{3}$/);
  assert.equal(roomCodeForKey('CSEN 502|1|lecture'), room);
  assert.match(slotAt(0, '1', 'CSEN 502', 'lecture').room, /^[A-D]\d\.\d{3}$/);
});

test('full fixture seeding repairs blank and generated legacy room placeholders', () => {
  for (const [index, room] of ['', 'F-CSEN502-1-lecture', undefined].entries()) {
    const slot = { _id: `slot-${index}`, groupNumber: '3', type: 'tutorial', room };
    const seeded = seedRoomCode('CSEN 502', slot, index);
    assert.match(seeded, /^[A-D]\d\.\d{3}$/);
    assert.equal(seedRoomCode('CSEN 502', slot, index), seeded);
  }
  assert.equal(seedRoomCode('CSEN 502', { groupNumber: '1', type: 'lecture', room: 'C7-212' }), 'C7.212');

  const offering = CourseOffering.hydrate({
    _id: new mongoose.Types.ObjectId(), course: new mongoose.Types.ObjectId(), term: new mongoose.Types.ObjectId(),
    slots: Array.from({ length: 6 }, (_, index) => ({ _id: new mongoose.Types.ObjectId(), type: 'lecture', groupNumber: String(index), day: 'Sunday', startTime: '08:00', endTime: '09:00', ...(index < 4 ? { room: `F-CSEN502-${index}` } : {}), maximumCapacity: 20 })),
  });
  offering.slots.forEach((slot, index) => { slot.room = seedRoomCode('CSEN 502', slot, index); });
  assert.equal(offering.validateSync(), undefined);
});
