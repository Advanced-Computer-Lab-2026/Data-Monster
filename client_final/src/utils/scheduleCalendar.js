export const buildWeeklyScheduleRows = (entries = [], days) => {
  const byDay = Object.fromEntries(days.map((day) => [day, []]));
  for (const entry of entries) {
    const dayEntries = byDay[entry.slot?.day];
    if (dayEntries) dayEntries.push(entry);
  }
  for (const day of days) {
    byDay[day].sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime) || a.slot.endTime.localeCompare(b.slot.endTime));
  }
  return { byDay, rowCount: Math.max(6, ...days.map((day) => byDay[day].length)) };
};

export const scheduleReviewLabel = (status = '') => {
  if (!status) return 'Status unavailable';
  if (status === 'readyForStudentReview') return 'Ready for Student Review';
  return status.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (character) => character.toUpperCase());
};
