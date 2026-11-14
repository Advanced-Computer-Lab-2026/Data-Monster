const CourseOffering = require('../models/CourseOffering');

const MAX_PERIODS_PER_DAY = 6;

function getDailyPeriodCounts(entries, offeringsById) {
  const periodsByDay = new Map();
  for (const entry of entries || []) {
    const offeringId = entry.offering?._id || entry.offering;
    const slotId = entry.slot?._id || entry.slot;
    const offering = offeringsById.get(String(offeringId));
    const slot = offering?.slots?.find((item) => String(item._id) === String(slotId));
    if (!slot) continue;
    if (!periodsByDay.has(slot.day)) periodsByDay.set(slot.day, new Set());
    periodsByDay.get(slot.day).add(`${slot.startTime}-${slot.endTime}`);
  }
  return periodsByDay;
}

function findOverLimitDays(entries, offeringsById) {
  return [...getDailyPeriodCounts(entries, offeringsById)]
    .filter(([, periods]) => periods.size > MAX_PERIODS_PER_DAY)
    .map(([day, periods]) => ({ day, count: periods.size }));
}

async function validateDailyPeriodLimit(entries) {
  const overLimit = await inspectDailyPeriodLimit(entries);
  if (overLimit.length) {
    const details = overLimit.map(({ day, count }) => `${day} has ${count}`).join(', ');
    throw Object.assign(new Error(`A schedule may contain at most ${MAX_PERIODS_PER_DAY} periods per day. ${details}.`), { status: 400 });
  }
  return true;
}

async function inspectDailyPeriodLimit(entries) {
  const offeringIds = [...new Set((entries || []).map((entry) => String(entry.offering?._id || entry.offering)).filter(Boolean))];
  const offerings = offeringIds.length ? await CourseOffering.find({ _id: { $in: offeringIds } }).select('slots').lean() : [];
  const byId = new Map(offerings.map((offering) => [String(offering._id), offering]));
  return findOverLimitDays(entries, byId);
}

module.exports = { MAX_PERIODS_PER_DAY, getDailyPeriodCounts, findOverLimitDays, inspectDailyPeriodLimit, validateDailyPeriodLimit };
