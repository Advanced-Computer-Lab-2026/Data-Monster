import React from 'react';
import { buildWeeklyScheduleRows } from '../utils/scheduleCalendar.js';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function WeeklyScheduleCalendar({ schedule }) {
  if (!schedule) return null;
  const { byDay, rowCount } = buildWeeklyScheduleRows(schedule.entries || [], days);
  return <>
    <div className="week-calendar-scroll"><table className="week-calendar" aria-label="Weekly student schedule">
      <thead><tr><th scope="col">Period</th>{days.map((day) => <th scope="col" key={day}>{day}</th>)}</tr></thead>
      <tbody>{Array.from({ length: rowCount }, (_, periodIndex) => <tr key={periodIndex}>
        <th scope="row">Period {periodIndex + 1}</th>
        {days.map((day) => {
          const entry = byDay[day][periodIndex];
          return <td key={day}>{entry && <article className="schedule-period-entry">
            <strong>{entry.slot.startTime}–{entry.slot.endTime}</strong>
            <span className="schedule-session-type">{entry.slot.type?.toLowerCase() === 'lecture' ? 'Lecture' : entry.slot.type?.toLowerCase() === 'tutorial' ? 'Tutorial' : entry.slot.type}</span>
            <span className="schedule-course-name"><b>{entry.courseCode}</b> · {entry.courseName}</span>
            <small>Group {entry.slot.groupNumber}{entry.slot.room ? ` · ${entry.slot.room}` : ''}</small>
          </article>}</td>;
        })}
      </tr>)}</tbody>
    </table></div>
    <div className="week-calendar-responsive" aria-label="Weekly student schedule by day">
      {days.map((day) => <section className="week-day-card" key={day}>
        <header><h3>{day}</h3><span>{byDay[day].length} {byDay[day].length === 1 ? 'session' : 'sessions'}</span></header>
        {byDay[day].length ? byDay[day].map((entry, periodIndex) => <article className="schedule-period-entry" key={`${entry.courseCode}-${entry.slot._id || periodIndex}`}>
          <strong>Period {periodIndex + 1} · {entry.slot.startTime}–{entry.slot.endTime}</strong>
          <span className="schedule-session-type">{entry.slot.type?.toLowerCase() === 'lecture' ? 'Lecture' : entry.slot.type?.toLowerCase() === 'tutorial' ? 'Tutorial' : entry.slot.type}</span>
          <span className="schedule-course-name"><b>{entry.courseCode}</b> · {entry.courseName}</span>
          <small>Group {entry.slot.groupNumber}{entry.slot.room ? ` · ${entry.slot.room}` : ''}</small>
        </article>) : <p className="week-day-empty">No sessions</p>}
      </section>)}
    </div>
  </>;
}
