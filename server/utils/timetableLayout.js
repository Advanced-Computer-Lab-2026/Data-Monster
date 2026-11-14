const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PERIODS_PER_DAY = 6;
const WEEKLY_PERIODS = DAYS.length * PERIODS_PER_DAY;
const crypto = require('crypto');
const { normalizeExistingRoomCode } = require('./roomCode');

function roomCodeForKey(key) {
  const index = crypto.createHash('sha256').update(String(key)).digest().readUInt32BE(0) % 36000;
  const building = 'ABCD'[Math.floor(index / 9000)];
  const withinBuilding = index % 9000;
  const branch = Math.floor(withinBuilding / 1000) + 1;
  const floor = Math.floor((withinBuilding % 1000) / 100);
  const room = String(withinBuilding % 100).padStart(2, '0');
  return `${building}${branch}.${floor}${room}`;
}

function seedRoomCode(courseCode, slot, index = 0) {
  return normalizeExistingRoomCode(slot.room)
    || roomCodeForKey(`seed|${courseCode}|${slot.groupNumber}|${slot.type}|${slot._id || index}|${slot.room || ''}`);
}

function timetablePositionMap(batches, typesByCode) {
  const neighbours = new Map();
  for (const { courseCodes } of batches) {
    const codes = [...new Set(courseCodes)];
    for (const code of codes) {
      if (!neighbours.has(code)) neighbours.set(code, new Set());
      for (const other of codes) if (other !== code) neighbours.get(code).add(other);
    }
  }
  const positions = new Map();
  const ordered = [...neighbours.keys()].sort((a, b) => neighbours.get(b).size - neighbours.get(a).size || a.localeCompare(b));
  for (const code of ordered) {
    const length = Math.max(1, typesByCode.get(code)?.length || 1);
    const blocked = new Set();
    for (const neighbour of neighbours.get(code)) {
      const start = positions.get(neighbour);
      if (start !== undefined) for (let index = 0; index < (typesByCode.get(neighbour)?.length || 1); index += 1) blocked.add(start + index);
    }
    let start = 0;
    while (start + length <= WEEKLY_PERIODS && Array.from({ length }, (_, index) => start + index).some((slot) => blocked.has(slot))) start += 1;
    if (start + length > WEEKLY_PERIODS) throw new Error(`Unable to place non-overlapping fixture slots for ${code} within a six-period day`);
    positions.set(code, start);
  }
  return positions;
}

function slotAt(index, groupNumber, code, type, maximumCapacity = 30) {
  const normalized = groupNumber === '2'
    ? (Math.floor(index / PERIODS_PER_DAY) + 3) % DAYS.length * PERIODS_PER_DAY + index % PERIODS_PER_DAY
    : index;
  const day = DAYS[Math.floor(normalized / PERIODS_PER_DAY)];
  const hour = 8 + normalized % PERIODS_PER_DAY;
  const hhmm = (value) => `${String(value).padStart(2, '0')}:00`;
  return { type, groupNumber, day, startTime: hhmm(hour), endTime: hhmm(hour + 1), room: roomCodeForKey(`${code}|${groupNumber}|${type}`), maximumCapacity, assignedStudentCount: 0 };
}

module.exports = { DAYS, PERIODS_PER_DAY, WEEKLY_PERIODS, timetablePositionMap, slotAt, roomCodeForKey, seedRoomCode };
