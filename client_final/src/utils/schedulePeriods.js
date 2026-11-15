export const MAX_PERIODS_PER_DAY = 5;
export const SCHEDULE_PERIODS = [
  { startTime: '08:15', endTime: '09:45' },
  { startTime: '10:00', endTime: '11:30' },
  { startTime: '11:45', endTime: '13:15' },
  { startTime: '13:45', endTime: '15:15' },
  { startTime: '15:45', endTime: '17:15' }
];

export function getPeriodLimitIssues(entries, offerings) {
  const offeringById = new Map((offerings || []).map((offering) => [String(offering._id), offering]));
  const periodsByDay = new Map();
  for (const entry of entries || []) {
    const offering = offeringById.get(String(entry.offeringId || entry.offering?._id || entry.offering || ''));
    const slotId = entry.slotId || entry.slot?._id || entry.slot;
    const slot = offering?.slots?.find((item) => String(item._id) === String(slotId));
    if (!slot) continue;
    if (!periodsByDay.has(slot.day)) periodsByDay.set(slot.day, new Set());
    periodsByDay.get(slot.day).add(`${slot.startTime}-${slot.endTime}`);
  }
  return [...periodsByDay]
    .filter(([, periods]) => periods.size > MAX_PERIODS_PER_DAY)
    .map(([day, periods]) => `${day} has ${periods.size} periods; the maximum is ${MAX_PERIODS_PER_DAY}.`);
}
