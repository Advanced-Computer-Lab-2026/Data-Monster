import React from 'react';
import { buildWeeklyScheduleRows, formatScheduleTime } from '../utils/scheduleCalendar.js';
import { SCHEDULE_PERIODS } from '../utils/schedulePeriods.js';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday'];
const sessionClass = (type) => {
  const normalized = String(type || '').toLowerCase();
  if (normalized === 'lecture') return 'session-lecture';
  if (normalized === 'tutorial' || normalized === 'tut') return 'session-tutorial';
  if (normalized === 'lab' || normalized === 'laboratory') return 'session-lab';
  return 'session-other';
};
const sessionLabel = (type) => String(type || '').toLowerCase() === 'tut' ? 'Tutorial' : String(type || '').toLowerCase() === 'laboratory' ? 'Lab' : (type || 'Session');

export default function WeeklyScheduleCalendar({ schedule, onRemove, removing = false }) {
  if (!schedule) return null;
  const { byDay, rowCount } = buildWeeklyScheduleRows(schedule.entries || [], days);
  return <>
    <div className="week-calendar-scroll"><table className="week-calendar" aria-label="Weekly student schedule">
      <thead><tr><th scope="col">Day</th>{SCHEDULE_PERIODS.slice(0, rowCount).map((period, periodIndex) => <th scope="col" key={period.startTime}><span className="week-period-heading">Period {periodIndex + 1}</span><span className="week-period-time">{formatScheduleTime(period.startTime)} – {formatScheduleTime(period.endTime)}</span></th>)}</tr></thead>
      <tbody>{days.map((day) => <tr key={day}>
        <th scope="row">{day}</th>
        {Array.from({ length: rowCount }, (_, periodIndex) => {
          const entry = byDay[day][periodIndex];
          return <td key={periodIndex}>{entry && <article className={`schedule-period-entry ${sessionClass(entry.slot.type)}${onRemove ? ' is-removable' : ''}`}>
            <span className="schedule-entry-topline"><span className="schedule-session-type">{sessionLabel(entry.slot.type)}</span>{onRemove && <button type="button" className="schedule-slot-remove" aria-label={`Remove ${entry.courseCode} ${entry.slot.type} slot`} title="Remove assigned slot" disabled={removing} onClick={() => onRemove(entry)}>×</button>}</span>
            <span className="schedule-course-name"><b>{entry.courseCode}</b> · {entry.courseName}</span>
            <small>Group {entry.slot.groupNumber}{entry.slot.room ? ` · ${entry.slot.room}` : ''}</small>
          </article>}</td>;
        })}
      </tr>)}</tbody>
    </table></div>
    <div className="week-calendar-responsive" aria-label="Weekly student schedule by day">
      {days.map((day) => <section className={`week-day-card${byDay[day].some(Boolean) ? '' : ' is-empty'}`} key={day}>
        <header><h3>{day}</h3><span>{byDay[day].filter(Boolean).length} {byDay[day].filter(Boolean).length === 1 ? 'session' : 'sessions'}</span></header>
        {byDay[day].some(Boolean) ? byDay[day].map((entry, periodIndex) => entry && <article className={`schedule-period-entry ${sessionClass(entry.slot.type)}${onRemove ? ' is-removable' : ''}`} key={`${entry.courseCode}-${entry.slot._id || periodIndex}`}>
          <strong>Period {periodIndex + 1} · {formatScheduleTime(entry.slot.startTime)}–{formatScheduleTime(entry.slot.endTime)}</strong>
          <span className="schedule-entry-topline"><span className="schedule-session-type">{sessionLabel(entry.slot.type)}</span>{onRemove && <button type="button" className="schedule-slot-remove" aria-label={`Remove ${entry.courseCode} ${entry.slot.type} slot`} title="Remove assigned slot" disabled={removing} onClick={() => onRemove(entry)}>×</button>}</span>
          <span className="schedule-course-name"><b>{entry.courseCode}</b> · {entry.courseName}</span>
          <small>Group {entry.slot.groupNumber}{entry.slot.room ? ` · ${entry.slot.room}` : ''}</small>
        </article>) : <p className="week-day-empty">No sessions</p>}
      </section>)}
    </div>
  </>;
}
