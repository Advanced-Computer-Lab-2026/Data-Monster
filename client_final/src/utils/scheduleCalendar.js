import { SCHEDULE_PERIODS } from './schedulePeriods.js';

export const formatScheduleTime = (value = '') => {
  const match = String(value).match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return value || '';
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12}:${match[2]} ${suffix}`;
};

export const buildWeeklyScheduleRows = (entries = [], days) => {
  const byDay = Object.fromEntries(days.map((day) => [day, Array(SCHEDULE_PERIODS.length).fill(null)]));
  for (const day of days) {
    const dayEntries = (entries || [])
      .filter((entry) => entry.slot?.day === day)
      .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime) || a.slot.endTime.localeCompare(b.slot.endTime));
    for (const entry of dayEntries) {
      const exactPeriod = SCHEDULE_PERIODS.findIndex((period) => period.startTime === entry.slot.startTime && period.endTime === entry.slot.endTime);
      const periodIndex = exactPeriod >= 0 && !byDay[day][exactPeriod]
        ? exactPeriod
        : byDay[day].findIndex((existing) => existing === null);
      if (periodIndex >= 0) byDay[day][periodIndex] = entry;
    }
  }
  return { byDay, rowCount: SCHEDULE_PERIODS.length };
};

export const scheduleReviewLabel = (status = '') => {
  if (!status) return 'Status unavailable';
  if (status === 'readyForStudentReview') return 'Ready for Student Review';
  return status.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (character) => character.toUpperCase());
};
