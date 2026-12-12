const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const weekdayForDate = (date) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
const addUtcDays = (date, count) => {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + count);
  return next.toISOString().slice(0, 10);
};
const datesForWeekday = (startDate, weekday, horizonDays = 30) => Array.from({ length: horizonDays }, (_, offset) => addUtcDays(startDate, offset))
  .filter((date) => weekdayForDate(date) === weekday);

module.exports = { WEEKDAYS, weekdayForDate, datesForWeekday };
