export const MAX_PERIODS_PER_DAY = 6;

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
