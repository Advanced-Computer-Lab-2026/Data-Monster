const timezone = () => process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';

const timeZoneOffset = (date, zone) => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset', hour: '2-digit' }).formatToParts(date);
  const value = parts.find((part) => part.type === 'timeZoneName')?.value || 'GMT+00:00';
  const match = value.match(/GMT([+-])(\d{2}):(\d{2})/);
  if (!match) return 0;
  return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
};

const localDateTime = (date, time) => {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  let instant = new Date(naive);
  instant = new Date(naive - timeZoneOffset(instant, timezone()) * 60000);
  instant = new Date(naive - timeZoneOffset(instant, timezone()) * 60000);
  return instant;
};
const hhmmMinutes = (value) => {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
};
const formatTime = (date) => new Intl.DateTimeFormat('en-GB', { timeZone: timezone(), hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
const formatDate = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const describeTime = (startAt, endAt) => ({ date: formatDate(startAt), startTime: formatTime(startAt), endTime: formatTime(endAt) });

module.exports = { timezone, localDateTime, hhmmMinutes, formatTime, formatDate, describeTime };
