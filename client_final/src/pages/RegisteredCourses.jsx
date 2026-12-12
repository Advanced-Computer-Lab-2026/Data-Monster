import React, { useCallback, useEffect, useRef, useState } from 'react';
import { studentsApi } from '../services/api.js';
import { formatScheduleTime } from '../utils/scheduleCalendar.js';
import GpaEstimateDrawer from '../components/GpaEstimateDrawer.jsx';
import { useStudentGpa } from '../hooks/useGpa.js';
import { uniqueCourses } from '../utils/gpa.js';

export function RegisteredCoursesList({ schedule, headerAction = null }) {
  const totalCredits = Number(schedule?.totalCreditHours || 0);
  return <section className="admin-card registered-courses-card">
    <div className="registered-courses-card-heading"><div><h3>Registered courses</h3>{schedule?.bachelorProjectSeason && <span>Bachelor project · {schedule.bachelorProjectSeason}</span>}</div><div className="gpa-estimate-button"><div className="registered-credit-total"><strong>{totalCredits}</strong><span>credit hours</span></div>{headerAction}</div></div>
    {schedule?.additionalCourses?.length > 0 && <div className="registered-additional-courses"><strong>Additional courses</strong><span>{schedule.additionalCourses.map((course) => course.code).join(', ')} · {schedule.additionalCoursesApprovalStatus}</span></div>}
      {schedule.entries?.length ? <div className="admin-table-wrap registered-courses-table-wrap"><table className="admin-table registered-course-table"><thead><tr><th>Course</th><th>Credits</th><th>Session</th><th>Group</th><th>Day and time</th><th>Room</th></tr></thead><tbody>
      {schedule.entries.map((entry, index) => <tr key={`${entry.courseCode}-${entry.slot.type}-${index}`}><td data-label="Course"><strong>{entry.courseCode}</strong><span className="registered-course-name">{entry.courseName}</span></td><td data-label="Credits">{entry.creditHours}</td><td data-label="Session"><span className="registered-session-badge">{entry.slot.type}</span></td><td data-label="Group">{entry.slot.groupNumber}</td><td data-label="Day and time" className="registered-course-time">{entry.slot.day}<span>{formatScheduleTime(entry.slot.startTime)}–{formatScheduleTime(entry.slot.endTime)}</span></td><td data-label="Room">{entry.slot.room || '—'}</td></tr>)}
    </tbody></table></div> : <div className="registered-courses-empty"><strong>No registered courses yet</strong><span>Your course sessions will appear here once a schedule is available.</span></div>}
  </section>;
}

export default function RegisteredCourses({ user }) {
  const isStudent = ['normalStudent', 'advisingStudent'].includes(user.role);
  const canBrowseStudents = ['advisor', 'coordinator', 'administrator'].includes(user.role);
  const [students, setStudents] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [schedule, setSchedule] = useState(null);
  const [message, setMessage] = useState('Loading registered courses…');
  const [loading, setLoading] = useState(true);
  const requestSequence = useRef(0);
  const [estimateOpen, setEstimateOpen] = useState(false);
  const gpaReport = useStudentGpa(isStudent ? 'me' : '');
  const estimateCourses = uniqueCourses(schedule?.entries || []);

  const loadSchedule = useCallback(async (studentId = '') => {
    const sequence = ++requestSequence.current;
    if (!isStudent && !studentId) {
      setSchedule(null);
      setMessage('');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const route = isStudent ? '/me/schedule' : `/${encodeURIComponent(studentId)}/schedule`;
      const { data } = await studentsApi.get(route);
      if (sequence !== requestSequence.current) return;
      setSchedule(data.schedule);
      setMessage('');
    } catch (error) {
      if (sequence !== requestSequence.current) return;
      setSchedule(null);
      setMessage(error.response?.data?.message || 'Unable to load registered courses.');
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [isStudent]);

  useEffect(() => {
    if (isStudent) { loadSchedule(); return () => { requestSequence.current += 1; }; }
    let active = true;
    const rosterRequest = user.role === 'advisor'
      ? studentsApi.get('/advising-roster')
      : studentsApi.get('/', { params: { accountStatus: 'active' } });
    rosterRequest.then(({ data }) => {
      if (!active) return;
      const roster = data.students || [];
      setStudents(roster);
      const first = roster[0]?.studentId || roster[0]?.id || '';
      setSelectedStudentId(first);
      if (first) loadSchedule(first);
      else setMessage('No students are available to view.');
    }).catch((error) => { if (active) { setLoading(false); setMessage(error.response?.data?.message || 'Unable to load the student list.'); } });
    return () => { active = false; requestSequence.current += 1; };
  }, [isStudent, loadSchedule, user.role]);

  return <section className="schedule-workspace registered-courses-page">
    <div className="admin-heading"><div><span className="admin-eyebrow">{isStudent ? 'STUDENT PORTAL' : 'STUDENT RECORDS'}</span><h2>Registered Courses</h2></div></div>
    {canBrowseStudents && <label className="admin-field registered-courses-student-select">Student<select value={selectedStudentId} onChange={(event) => { setSelectedStudentId(event.target.value); setSchedule(null); setMessage(''); loadSchedule(event.target.value); }}><option value="">Choose a student</option>{students.map((student) => <option key={student.id || student.studentId} value={student.studentId || student.id}>{student.fullName} · {student.studentId}</option>)}</select></label>}
    {message && <div className="admin-message" role="status">{message}</div>}
    {loading && <p role="status">Loading registered courses…</p>}
    {schedule && <>
      {schedule.periodLimitIssues?.length > 0 && <div className="admin-message schedule-period-limit-error" role="status">This existing schedule exceeds the daily limit and is displayed in full while it is corrected: {schedule.periodLimitIssues.map((issue) => `${issue.day} (${issue.count})`).join(', ')}.</div>}
      <RegisteredCoursesList schedule={schedule} headerAction={isStudent && gpaReport.data && estimateCourses.length > 0 ? <button type="button" className="admin-primary" onClick={() => setEstimateOpen(true)}>Estimate GPA</button> : null} />
      <GpaEstimateDrawer open={estimateOpen} onClose={() => setEstimateOpen(false)} eyebrow={`WHAT-IF${schedule.term?.name ? ` · ${String(schedule.term.name).toUpperCase()}` : ''}`} title="Estimate your GPA" intro="Pick the grade you expect in each course. Nothing is saved." courses={estimateCourses} gpa={gpaReport.data} />
    </>}
  </section>;
}