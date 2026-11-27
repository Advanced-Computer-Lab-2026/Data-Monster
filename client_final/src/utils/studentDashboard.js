const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function relativeTime(value, now = new Date()) {
  if (!value) return '';
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return '';
  const elapsed = now.getTime() - timestamp;
  const minutes = Math.floor(Math.abs(elapsed) / 60000);
  const direction = elapsed <= 0 ? 1 : -1;
  if (minutes < 1) return 'Just now';
  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'always' });
  if (minutes < 60) return formatter.format(direction * minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return formatter.format(direction * hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days < 7) return formatter.format(direction * days, 'day');
  if (days < 30) return formatter.format(direction * Math.floor(days / 7), 'week');
  if (days < 365) return formatter.format(direction * Math.floor(days / 30), 'month');
  return formatter.format(direction * Math.floor(days / 365), 'year');
}

export function getUpcomingClasses(entries = [], now = new Date(), limit = 3) {
  const currentDay = now.getDay();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  return (entries || [])
    .filter((entry) => DAYS.includes(entry.slot?.day) && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(entry.slot?.startTime || ''))
    .map((entry) => {
      const dayIndex = DAYS.indexOf(entry.slot.day);
      const [hour, minute] = entry.slot.startTime.split(':').map(Number);
      let daysAhead = (dayIndex - currentDay + 7) % 7;
      if (daysAhead === 0 && hour * 60 + minute <= currentMinutes) daysAhead = 7;
      return { entry, daysAhead, day: entry.slot.day, startMinutes: hour * 60 + minute };
    })
    .sort((left, right) => left.daysAhead - right.daysAhead || left.startMinutes - right.startMinutes)
    .slice(0, Math.max(0, limit));
}

export function getNotificationType(notification = {}) {
  const text = `${notification.title || ''} ${notification.message || ''}`.toLowerCase();
  if (/wallet|payment|refund|service request/.test(text)) return { key: 'service', label: 'Service' };
  if (/grade|gpa|academic|course|registration|transcript/.test(text)) return { key: 'academic', label: 'Academic' };
  if (/request|approval|approved|rejected|pending|awaiting/.test(text)) return { key: 'request', label: 'Request' };
  if (/swap|schedule|timetable|slot/.test(text)) return { key: 'schedule', label: 'Schedule' };
  return { key: 'service', label: 'Service' };
}

export function getNotificationDueDate(notification = {}) {
  return notification.dueAt || notification.deadline || notification.expiresAt || notification.details?.dueAt || notification.details?.deadline || null;
}

export function notificationNeedsAction(notification = {}, now = new Date()) {
  const text = `${notification.title || ''} ${notification.message || ''}`.toLowerCase();
  if (/completed|approved|rejected|closed|resolved|cancelled|canceled/.test(text)) return false;
  const dueDate = getNotificationDueDate(notification);
  const hasFutureDeadline = dueDate && Number.isFinite(new Date(dueDate).getTime()) && new Date(dueDate).getTime() >= now.getTime();
  if (hasFutureDeadline) return true;
  return /\b(open|pending|awaiting|requires action|action required)\b/.test(text);
}

export function getUnreadNotificationCount(notifications = []) {
  return notifications.filter((notification) => !notification.isRead).length;
}

export function normalizeSemesterText(value = '') {
  return String(value)
    .replace(/\b(\d+)(st|nd|rd|th)\s+semester\b/gi, 'Semester $1')
    .replace(/\bsemester\s+(\d+)\b/gi, 'Semester $1');
}

export function studyGroupLabel(value = '') {
  return String(value || 'Not available')
    .replace(/^\d+(?:st|nd|rd|th)\s+semester\s*[-·,]?\s*/i, '')
    .replace(/^semester\s+\d+\s*[-·,]?\s*/i, '') || 'Not available';
}
