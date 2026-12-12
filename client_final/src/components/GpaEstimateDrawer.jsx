import React, { useMemo, useState } from 'react';
import useDialogFocus from '../hooks/useDialogFocus.js';
import { GRADE_OPTIONS, formatGpa, gpaStatus, projectGpa } from '../utils/gpa.js';
import './Gpa.css';

const statusText = {
  probation: 'Probation warning: projected 3.71 or higher',
  atRisk: 'At risk: projected 3.50 to 3.70',
  honors: 'On track for honors: projected 0.9 or better',
  good: 'Good standing',
  none: 'Pick grades to see a projection'
};

// Starting grade for every course: the option closest to the current GPA.
function startingGrade(current) {
  if (current === null || current === undefined) return '3.0';
  const passing = GRADE_OPTIONS.filter((option) => Number(option) <= 4.0);
  return passing.reduce((best, option) => (Math.abs(Number(option) - current) < Math.abs(Number(best) - current) ? option : best), passing[0]);
}

// Side drawer used by "Estimate GPA" (Registered Courses) and "Predict GPA" (Graduation Plan).
// Nothing is saved: grades live only in this drawer.
export default function GpaEstimateDrawer({ open, onClose, eyebrow, title, intro, courses = [], gpa }) {
  const dialogRef = useDialogFocus(open, onClose);
  const initial = startingGrade(gpa?.calculated);
  const [picks, setPicks] = useState({});
  const expected = useMemo(() => courses.map((course) => ({ ...course, grade: picks[course.courseCode] || initial })), [courses, picks, initial]);
  const projection = projectGpa(gpa?.counted || [], expected);
  const status = gpaStatus(projection.cumulative);
  if (!open) return null;

  return <div className="gpa-drawer-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <aside ref={dialogRef} tabIndex={-1} className="gpa-drawer" role="dialog" aria-modal="true" aria-labelledby="gpa-drawer-title">
      <div className="gpa-drawer-heading">
        <div><span className="admin-eyebrow">{eyebrow}</span><h2 id="gpa-drawer-title">{title}</h2></div>
        <button type="button" className="gpa-drawer-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <p className="gpa-drawer-intro">{intro}</p>
      {courses.length ? <div className="gpa-drawer-courses">
        {expected.map((course) => <label key={course.courseCode} className="gpa-drawer-course">
          <span><strong>{course.courseCode}</strong> <span className="gpa-term-chip">· {course.creditHours} h</span><small>{course.courseName}</small></span>
          <select value={course.grade} onChange={(event) => setPicks((current) => ({ ...current, [course.courseCode]: event.target.value }))} aria-label={`Expected grade for ${course.courseCode}`}>
            {GRADE_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>)}
      </div> : <p className="gpa-drawer-intro">No courses are available for this term.</p>}
      <div className="gpa-drawer-results">
        <div className="gpa-drawer-result"><span>Projected term GPA</span><strong>{formatGpa(projection.term)}</strong></div>
        <div className="gpa-drawer-result is-primary"><span>Projected cumulative</span><strong>{formatGpa(projection.cumulative)}</strong><small>Now {formatGpa(gpa?.calculated)}</small></div>
      </div>
      <div className={`gpa-drawer-status is-${status.key}`} role="status">{statusText[status.key]}</div>
      <p className="gpa-drawer-intro">German scale: lower is better. A course you are retaking replaces its old grade.</p>
    </aside>
  </div>;
}