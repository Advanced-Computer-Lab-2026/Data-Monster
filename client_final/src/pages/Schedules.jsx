
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { calendarApi, schedulesApi, studentsApi } from '../services/api.js';

import AdvisorPreferencesPanel from './AdvisorPreferencesPanel.jsx';
import AdvisingDraftPanel from './AdvisingDraftPanel.jsx';
import AdvisingScheduleAssignment from './AdvisingScheduleAssignment.jsx';
import { getPeriodLimitIssues } from '../utils/schedulePeriods.js';
import { scheduleReviewLabel } from '../utils/scheduleCalendar.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import WeeklyScheduleCalendar from '../components/WeeklyScheduleCalendar.jsx';

const emptyEntry = () => ({ courseId: '', offeringId: '', slotId: '' });

export default function Schedules({ user }) {
  const { requestConfirmation } = useConfirmation();
  const isCoordinator = user.role === 'coordinator';
  const isStudent = ['normalStudent', 'advisingStudent'].includes(user.role);
  const isNormalStudent = user.role === 'normalStudent';
  const [terms, setTerms] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [termId, setTermId] = useState('');
  const [major, setMajor] = useState('CS');
  const [semester, setSemester] = useState('1');
  const [studyGroup, setStudyGroup] = useState('');
  const [entries, setEntries] = useState([emptyEntry()]);
  const [studentId, setStudentId] = useState(user.studentId || '');
  const [viewableStudents, setViewableStudents] = useState([]);
  const [viewStudentSearch, setViewStudentSearch] = useState('');
  const [students, setStudents] = useState([]);
  const [assignStudentId, setAssignStudentId] = useState('');
  const [assignmentGroups, setAssignmentGroups] = useState([]);
  const [assignStudyGroup, setAssignStudyGroup] = useState('');
  const [schedule, setSchedule] = useState(null);
  const [scheduleStudentName, setScheduleStudentName] = useState('');
  const scheduleViewerRef = useRef(null);
  const [eligibleCourses, setEligibleCourses] = useState([]);
  const [selectedEligibleCourse, setSelectedEligibleCourse] = useState('');
  const [courseSlots, setCourseSlots] = useState([]);
  const [selectedSlotByType, setSelectedSlotByType] = useState({});
  const [projectEligibility, setProjectEligibility] = useState(null);
  const [projectSeason, setProjectSeason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarFeedback, setCalendarFeedback] = useState(null);

  const loadOptions = useCallback(async () => {
    if (!isCoordinator) return;
    try {
      const { data } = await schedulesApi.get('/options');
      setTerms(data.terms); setOfferings(data.offerings);
      const termWithOfferings = data.terms.find((term) => data.offerings.some((offering) => String(offering.term?._id) === String(term._id)));
      setTermId((current) => current || termWithOfferings?._id || data.terms[0]?._id || '');
      const { data: studentData } = await studentsApi.get('/', { params: { studentType: 'normal', accountStatus: 'active' } });
      const normalStudents = studentData.students || [];
      setStudents(normalStudents);
      setAssignStudentId((current) => current || normalStudents[0]?.id || '');
      if (normalStudents[0]) {
        setMajor((current) => current || normalStudents[0].major || 'CS');
        setSemester((current) => current === '1' ? String(normalStudents[0].currentSemester || 1) : current);
      }
      if (!data.offerings.length) setMessage('No published course offerings are available yet. Publish the required offerings to enable template creation and assignment.');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load schedule options.'); }
  }, [isCoordinator]);
  useEffect(() => { loadOptions(); }, [loadOptions]);

  useEffect(() => {
    if (!isStudent || !(user.studentId || user._id)) return undefined;
    let active = true;
    const refreshOwnSchedule = async () => {
      try {
        const { data } = await studentsApi.get('/me/schedule');
        if (!active) return;
        setStudentId(user.studentId || user._id);
        setSchedule(data.schedule);
        setScheduleStudentName(data.student.fullName || '');
        setMessage('');
      } catch (error) {
        if (!active) return;
        setSchedule(null);
        setScheduleStudentName('');
        if (error.response?.status === 404) setMessage('Your schedule will appear here when your advisor marks it ready for student review. This page checks for updates automatically.');
        else setMessage(error.response?.data?.message || 'Unable to load your schedule.');
      }
    };
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') refreshOwnSchedule(); };
    refreshOwnSchedule();
    const interval = user.role === 'advisingStudent' ? window.setInterval(refreshWhenVisible, 5000) : null;
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      if (interval) window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [isStudent, isNormalStudent, user.role, user.studentId, user._id]);

  useEffect(() => {
    if (!['advisor', 'coordinator'].includes(user.role)) return;
    const rosterRequest = user.role === 'coordinator'
      ? studentsApi.get('/', { params: { accountStatus: 'active' } })
      : studentsApi.get('/advising-roster');
    rosterRequest
      .then(({ data }) => setViewableStudents((data.students || []).map((student) => ({
        ...student,
        id: String(student.id),
        studentId: student.studentId || '',
        studentType: student.studentType || 'advising'
      }))))
      .catch(() => setViewableStudents([]));
  }, [user.role]);

  const showUpdatedStudentSchedule = useCallback(async (studentRecordId, selectedTermId) => {
    const selected = viewableStudents.find((student) => String(student.id) === String(studentRecordId));
    const identifier = selected?.studentId || studentRecordId;
    const { data } = await studentsApi.get(`/${encodeURIComponent(identifier)}/schedule`, { params: { termId: selectedTermId } });
    setStudentId(identifier);
    setSchedule(data.schedule);
    setScheduleStudentName(data.student.fullName || '');
    setMessage(`${data.student.fullName} · ${data.schedule.term?.name || ''} · ${data.schedule.status}`);
    window.requestAnimationFrame(() => scheduleViewerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [viewableStudents]);

  useEffect(() => {
    if (!isCoordinator || !assignStudentId || !termId) { setAssignmentGroups([]); setAssignStudyGroup(''); return undefined; }
    const selectedStudent = students.find((student) => student.id === assignStudentId);
    if (!selectedStudent?.major || !selectedStudent.currentSemester) { setAssignmentGroups([]); setAssignStudyGroup(''); return undefined; }
    let active = true;
    schedulesApi.get('/templates', { params: { major: selectedStudent.major, semester: selectedStudent.currentSemester, termId } })
      .then(({ data }) => {
        if (!active) return;
        const groups = [...new Set(data.templates.map((template) => template.studyGroup))];
        setAssignmentGroups(groups);
        setAssignStudyGroup((current) => groups.includes(current) ? current : groups.includes(selectedStudent.studyGroup) ? selectedStudent.studyGroup : groups[0] || '');
      })
      .catch(() => { if (active) { setAssignmentGroups([]); setAssignStudyGroup(''); } });
    return () => { active = false; };
  }, [isCoordinator, students, assignStudentId, termId, templates]);

  const loadTemplate = async (showStatus = true) => {
    if (!termId || !studyGroup.trim()) { setMessage('Select a term and enter a study group to load its template.'); return; }
    try {
      const { data } = await schedulesApi.get('/templates', { params: { major, semester, studyGroup, termId } });
      const found = data.templates[0];
      setEntries(found?.entries.map((entry) => ({ courseId: entry.course?._id, offeringId: entry.offering?._id, slotId: entry.slot })) || [emptyEntry()]);
      setTemplates(data.templates);
      if (showStatus) setMessage(found ? 'Template loaded for editing.' : 'No template exists for this group yet.');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load template.'); }
  };

  const saveTemplate = async (event) => {
    event.preventDefault(); setMessage('');
    if (!termId || !studyGroup.trim()) { setMessage('Choose an academic term and enter a study group.'); return; }
    const periodIssues = getPeriodLimitIssues(entries, offerings);
    if (periodIssues.length) { setMessage(periodIssues.join(' ')); return; }
    if (!termOfferings.length) { setMessage('No published offerings match this term, major, and semester. Publish the course offerings first.'); return; }
    if (!entries.length || entries.some((entry) => !entry.courseId || !entry.offeringId || !entry.slotId)) {
      setMessage('Complete the course, offering, and teaching group for every row before saving.');
      return;
    }
    setBusy(true);
    try {
      await schedulesApi.put('/templates', { major, semester: Number(semester), studyGroup: studyGroup.trim(), termId, entries });
      await loadTemplate(false); setMessage('Standard schedule template saved.');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to save template.'); }
    finally { setBusy(false); }
  };

  const assignTemplate = async (event) => {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const { data } = await schedulesApi.put(`/students/${encodeURIComponent(assignStudentId)}/standard-template`, { termId, studyGroup: assignStudyGroup });
      const selectedStudent = students.find((student) => student.id === assignStudentId);
      const scheduleStudentId = selectedStudent?.studentId || assignStudentId;
      const { data: scheduleData } = await studentsApi.get(`/${encodeURIComponent(scheduleStudentId)}/schedule`, { params: { termId } });
      setStudentId(scheduleStudentId);
      setSchedule(scheduleData.schedule);
      setScheduleStudentName(scheduleData.student.fullName || '');
      setMessage(`${data.message} · ${scheduleData.student.fullName} · ${scheduleData.schedule.totalCreditHours} credit hours`);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to assign the standard schedule.'); }
    finally { setBusy(false); }
  };

  const viewSchedule = async (event) => {
    event?.preventDefault(); setMessage(''); setSchedule(null); setScheduleStudentName('');
    try {
      const { data } = await studentsApi.get(`/${encodeURIComponent(studentId)}/schedule`);
      setSchedule(data.schedule); setScheduleStudentName(data.student.fullName || ''); setMessage(`${data.student.fullName} · ${data.schedule.term?.name || ''} · ${data.schedule.status}`);
      if (['advisor', 'coordinator'].includes(user.role) && data.schedule.type === 'advising') {
        const [eligibleData, projectData] = await Promise.all([
          schedulesApi.get(`/advising/${encodeURIComponent(studentId)}/eligible-courses`, { params: { termId: data.schedule.term?._id } }),
          schedulesApi.get(`/advising/${encodeURIComponent(studentId)}/bachelor-project-eligibility`)
        ]);
        setEligibleCourses(eligibleData.data.courses || []); setProjectEligibility(projectData.data);
      }
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load this schedule.'); }
  };

  const loadCourseSlots = async (courseId) => {
    setSelectedEligibleCourse(courseId); setCourseSlots([]); setSelectedSlotByType({});
    if (!courseId || !schedule?.term?._id) return;
    try { const { data } = await schedulesApi.get(`/advising/${encodeURIComponent(studentId)}/courses/${encodeURIComponent(courseId)}/slots`, { params: { termId: schedule.term._id } }); setCourseSlots(data.slots || []); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load course slots.'); }
  };

  const changeAssignedSlot = async (entry) => {
    const slotId = selectedSlotByType[entry.slot.type]; if (!slotId) return;
    setBusy(true);
    try { await schedulesApi.put(`/advising/${encodeURIComponent(studentId)}/slot`, { termId: schedule.term._id, courseId: entry.courseId, componentType: entry.slot.type, slotId }); setMessage('Assigned slot changed. The schedule is now a draft and must be reviewed again.'); await viewSchedule(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to change the assigned slot.'); }
    finally { setBusy(false); }
  };

  const removeAssignedSlot = (entry) => {
    requestConfirmation({ action: 'remove', itemName: `${entry.courseCode} ${entry.slot.type} slot`, successMessage: 'Assigned slot removed. The schedule is now a draft and must be reviewed again.', onConfirm: async () => {
      setBusy(true);
      try { await schedulesApi.delete(`/advising/${encodeURIComponent(studentId)}/slot`, { data: { termId: schedule.term._id, courseId: entry.courseId, componentType: entry.slot.type } }); setMessage('Assigned slot removed. The schedule is now a draft and must be reviewed again.'); await viewSchedule(); }
      catch (error) { const text = error.response?.data?.message || 'Unable to remove the assigned slot.'; setMessage(text); throw new Error(text); }
      finally { setBusy(false); }
    } });
  };

  const removeTemplateCourse = (index, courseName) => requestConfirmation({
    action: 'remove', itemName: courseName || `course ${index + 1} from the template`,
    successMessage: `${courseName || 'Course'} removed from the template.`,
    onConfirm: async () => setEntries((current) => current.filter((_, itemIndex) => itemIndex !== index)),
  });

  const addBachelorProject = async () => {
    const season = projectSeason || schedule?.bachelorProjectSeason || schedule?.term?.season; if (!season) return; setBusy(true);
    try { const { data } = await schedulesApi.patch(`/advising/${encodeURIComponent(studentId)}/bachelor-project`, { termId: schedule.term._id, season }); setMessage(data.message); await viewSchedule(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to add the bachelor project.'); }
    finally { setBusy(false); }
  };

  const downloadSchedule = async () => {
    try {
      const response = await studentsApi.get(`/${encodeURIComponent(studentId)}/schedule/export`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data); const link = document.createElement('a'); link.href = url; link.download = `${user.studentId || 'student'}-processed-schedule.csv`; link.click(); URL.revokeObjectURL(url);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to download the processed schedule.'); }
  };

  const connectCalendar = async () => {
    setCalendarBusy(true);
    const popup = window.open('about:blank', 'google-calendar-oauth', 'width=600,height=700');
    setCalendarFeedback({ tone: 'info', text: 'Connecting to Google Calendar… complete the authorization in the Google window.' });
    try {
      const { data } = await calendarApi.get('/google/connect');
      if (!popup) {
        setCalendarFeedback({ tone: 'error', text: 'The Google sign-in window was blocked. Allow popups for this site, then try again.' });
        setCalendarBusy(false);
        return;
      }
      const callbackOrigin = new URL(new URL(data.authorizationUrl).searchParams.get('redirect_uri')).origin;
      popup.location = data.authorizationUrl;
      let settled = false;
      let closeTimer;
      const finish = (feedback) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('message', onMessage);
        window.clearInterval(closeTimer);
        setCalendarFeedback(feedback);
        setCalendarBusy(false);
      };
      const onMessage = (event) => {
        if (event.source !== popup || event.origin !== callbackOrigin || event.data?.type !== 'google-calendar-oauth') return;
        if (event.data.status === 'success') finish({ tone: 'success', text: 'Google Calendar connected. Click “Sync processed schedule” to add your classes.' });
        else if (event.data.status === 'cancelled') finish({ tone: 'error', text: 'Google Calendar connection was cancelled.' });
        else finish({ tone: 'error', text: 'Google Calendar could not connect. Check the server log and try again.' });
      };
      window.addEventListener('message', onMessage);
      closeTimer = window.setInterval(() => {
        if (popup.closed) {
          window.setTimeout(() => finish({ tone: 'error', text: 'Google Calendar authorization window closed before the connection completed.' }), 300);
        }
      }, 500);
    } catch (error) {
      popup?.close();
      setCalendarFeedback({ tone: 'error', text: error.response?.data?.message || 'Unable to start Google Calendar connection.' });
      setCalendarBusy(false);
    }
  };
  const syncCalendar = async () => {
    setCalendarBusy(true);
    setCalendarFeedback({ tone: 'info', text: 'Syncing your processed schedule to Google Calendar…' });
    try {
      const { data } = await calendarApi.post('/google/sync', { termId: schedule?.term?._id });
      setCalendarFeedback({ tone: 'success', text: `${data.eventsSynced} recurring ${data.eventsSynced === 1 ? 'event' : 'events'} synced for ${data.term} (${data.timezone}).`, link: data.firstEventUrl });
    }
    catch (error) { setCalendarFeedback({ tone: 'error', text: error.response?.data?.message || 'Unable to sync Google Calendar.' }); }
    finally { setCalendarBusy(false); }
  };

  const changeEntry = (index, field, value) => setEntries((current) => current.map((entry, i) => {
    if (index !== i) return entry;
    const next = { ...entry, [field]: value };
    if (field === 'offeringId') next.courseId = offerings.find((offering) => offering._id === value)?.course?._id || '';
    if (field === 'courseId') { next.offeringId = ''; next.slotId = ''; }
    if (field === 'offeringId') next.slotId = '';
    return next;
  }));

  const termOfferings = offerings.filter((offering) => String(offering.term?._id) === String(termId) && (!offering.eligibleMajors?.length || offering.eligibleMajors.includes(major)) && (!offering.eligibleSemesters?.length || offering.eligibleSemesters.includes(Number(semester))));
  const eligibleCourseChoices = [...new Map(eligibleCourses.map((row) => [String(row.course._id), row])).values()];
  const templatePeriodIssues = getPeriodLimitIssues(entries, offerings);
  const projectSeasonValue = projectSeason || schedule?.bachelorProjectSeason || (['Winter', 'Spring'].includes(schedule?.term?.season) ? schedule.term.season : '');

  return <section className={`schedule-workspace${isStudent ? ' student-schedule-workspace' : ''}`}>
    <div className="admin-heading"><div><span className="admin-eyebrow">{isStudent ? 'STUDENT PORTAL' : 'SCHEDULE MANAGEMENT'}</span><h2>{isStudent ? 'My Schedule' : 'Schedule management'}</h2>
      {isStudent && schedule && <div className="schedule-student-summary"><strong>{scheduleStudentName}</strong><span className={`schedule-review-status status-${String(schedule.status || '').toLowerCase()}`} data-status={schedule.status} aria-label="Schedule review status">{scheduleReviewLabel(schedule.status)}</span><span className="schedule-term-label">{schedule.term?.name || ''}</span></div>}
    </div><div className="schedule-header-actions"><button type="button" className="schedule-print-button" onClick={() => window.print()} aria-label="Print schedule" disabled={!schedule}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z"/><path d="M17 11h.01"/></svg>Print Schedule</button>{isStudent && schedule?.status === 'processed' && <button type="button" className="schedule-print-button" onClick={downloadSchedule}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M5 17v4h14v-4"/></svg>Download processed schedule</button>}</div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    {['advisor', 'coordinator'].includes(user.role) && <><AdvisingScheduleAssignment /><AdvisingDraftPanel onScheduleUpdated={showUpdatedStudentSchedule} canProcessSchedule canRequestMandatoryRemoval={user.role === 'advisor'} /><AdvisorPreferencesPanel /></>}
    {isCoordinator && <form className="admin-card admin-form admin-template" onSubmit={saveTemplate}>
      <h3>Standard schedule templates</h3><p>Create or update the standard student timetable for a major, semester, study group and term. Published offerings only.</p>
      <div className="admin-form-grid">
        <label className="admin-field">Major<select value={major} onChange={(e) => setMajor(e.target.value)}><option>CS</option><option>DMET</option></select></label>
        <label className="admin-field">Semester<select value={semester} onChange={(e) => setSemester(e.target.value)}>{Array.from({ length: 10 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}</select></label>
        <label className="admin-field">Study group<input value={studyGroup} onChange={(e) => setStudyGroup(e.target.value)} required placeholder="e.g. 5th Semester - Group 1" /></label>
        <label className="admin-field">Academic term<select value={termId} onChange={(e) => setTermId(e.target.value)} required>{terms.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.academicYear}</option>)}</select></label>
      </div>
      <button type="button" className="admin-secondary" onClick={loadTemplate}>Load existing template</button>
      <div className="admin-slot-heading"><h4>Course teaching groups</h4><button type="button" className="admin-secondary" onClick={() => setEntries((current) => [...current, emptyEntry()])}>Add course</button></div>
      <p className="schedule-period-limit-hint">A day can have up to 6 distinct class periods. Courses at the same time count as one period.</p>
      {templatePeriodIssues.length > 0 && <div className="admin-message schedule-period-limit-error" role="alert">{templatePeriodIssues.join(' ')}</div>}
      {entries.map((entry, index) => {
        const available = termOfferings.filter((offering) => !entry.courseId || String(offering.course?._id) === String(entry.courseId));
        const selectedOffering = offerings.find((offering) => offering._id === entry.offeringId);
        return <fieldset className="admin-slot" key={index}><legend>Course {index + 1}</legend>
          <div className="admin-form-grid">
            <label className="admin-field">Published offering<select value={entry.offeringId} onChange={(e) => changeEntry(index, 'offeringId', e.target.value)}><option value="">Select offering</option>{available.map((offering) => <option key={offering._id} value={offering._id}>{offering.course?.code} · {offering.course?.name}</option>)}</select></label>
            <label className="admin-field">Lecture / tutorial / lab group<select value={entry.slotId} onChange={(e) => changeEntry(index, 'slotId', e.target.value)} disabled={!selectedOffering}><option value="">Select group</option>{selectedOffering?.slots?.map((slot) => <option key={slot._id} value={slot._id}>{slot.type} {slot.groupNumber} · {slot.day} {slot.startTime}–{slot.endTime} · {slot.room}</option>)}</select></label>
          </div><button type="button" className="admin-remove" onClick={() => removeTemplateCourse(index, selectedOffering?.course?.code)} aria-label="Remove course">Remove</button>
        </fieldset>;
      })}
      <button className="admin-primary" disabled={busy || !entries.length || templatePeriodIssues.length > 0}>Save template</button>
      {templates.length > 0 && <p>Existing template loaded.</p>}
    </form>}
    <form className={`admin-card schedule-viewer${isStudent ? ' student-schedule-viewer' : ''}`} ref={scheduleViewerRef} onSubmit={viewSchedule}>
      {!isStudent && <><h3>View a student's schedule</h3><div className="schedule-viewer-controls">{['advisor', 'coordinator'].includes(user.role) && <label className="admin-field">Find student<input value={viewStudentSearch} onChange={(event) => setViewStudentSearch(event.target.value)} placeholder="Search name or ID, e.g. Farida or 61-2401" /></label>}<label className="admin-field">{['advisor', 'coordinator'].includes(user.role) ? 'Student' : 'Student ID'}{['advisor', 'coordinator'].includes(user.role) ? <select value={viewableStudents.find((student) => student.studentId === studentId)?.id || ''} onChange={(event) => {
        const selected = viewableStudents.find((student) => student.id === event.target.value);
        setStudentId(selected?.studentId || ''); setSchedule(null); setMessage('');
      }} required><option value="">Select a student</option>{viewableStudents.filter((student) => `${student.fullName} ${student.studentId}`.toLowerCase().includes(viewStudentSearch.trim().toLowerCase())).map((student) => <option key={student.id} value={student.id}>{student.fullName} · {student.studentId}{user.role === 'coordinator' ? ` · ${student.studentType === 'normal' ? 'Normal' : 'Advising'}` : ''}</option>)}</select> : <input value={studentId} onChange={(e) => setStudentId(e.target.value)} required inputMode="numeric" pattern="[0-9]{2}-[0-9]{4,5}" title="Enter the student number, for example 61-20001." placeholder="e.g. 61-20001" />}</label><button className="admin-primary" type="submit">View schedule</button></div></>}
      {schedule?.periodLimitIssues?.length > 0 && <div className="admin-message schedule-period-limit-error" role="status">This saved schedule has more than 6 periods on some days. It is shown in full while the schedule is being corrected: {schedule.periodLimitIssues.map((issue) => `${issue.day} (${issue.count})`).join(', ')}.</div>}
      {schedule && <div className="schedule-print-area"><div className="schedule-print-title"><h2>My Schedule</h2><p>{scheduleStudentName} · {schedule.term?.name || ''} · {scheduleReviewLabel(schedule.status)}</p></div><WeeklyScheduleCalendar schedule={schedule} /></div>}
      {schedule && ['advisor', 'coordinator'].includes(user.role) && schedule.type === 'advising' && <div className="admin-card">
        <h3>Assigned slots</h3>
        <p>Remove a lecture, tutorial, or lab directly from this list. The schedule returns to draft after a change and must be reviewed or processed again.</p>
        {schedule.entries.length > 0 ? <div className="admin-table-wrap"><table className="admin-table">
          <thead><tr><th>Course</th><th>Component</th><th>Assigned slot</th><th>Action</th></tr></thead>
          <tbody>{schedule.entries.map((entry) => <tr key={`${entry.courseId}-${entry.slot._id}`}>
            <td><strong>{entry.courseCode}</strong><br />{entry.courseName}</td>
            <td>{entry.slot.type}</td>
            <td>{entry.slot.groupNumber} · {entry.slot.day} {entry.slot.startTime}–{entry.slot.endTime}</td>
            <td><button className="admin-secondary" type="button" disabled={busy} onClick={() => removeAssignedSlot(entry)}>Remove slot</button></td>
          </tr>)}</tbody>
        </table></div> : <p>No assigned slots are available to remove.</p>}
      </div>}
      {schedule && ['advisor', 'coordinator'].includes(user.role) && schedule.type === 'advising' && <div className="admin-card">
        <h3>Eligible courses and teaching slots</h3><p>Eligible courses exclude completed courses, unmet prerequisites, future-semester courses and courses without a published offering in this term.</p>
        {eligibleCourseChoices.length > 0 ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Eligible course</th><th>Type</th><th>Credit hours</th><th>Action</th></tr></thead><tbody>{eligibleCourseChoices.map((row) => <tr key={row.course._id}><td><strong>{row.course.code}</strong><br />{row.course.name}</td><td>{row.course.category}</td><td>{row.course.creditHours}</td><td><button className="admin-secondary" type="button" onClick={() => loadCourseSlots(String(row.course._id))}>View slots</button></td></tr>)}</tbody></table></div> : <p>No additional courses are eligible for this student in the selected term.</p>}
        <label className="admin-field">Choose course to inspect slots<select value={selectedEligibleCourse} onChange={(event) => loadCourseSlots(event.target.value)}><option value="">Select a course</option>{[...new Map([...schedule.entries.map((entry) => ({ id: entry.courseId, code: entry.courseCode, name: entry.courseName })), ...eligibleCourses.map((row) => ({ id: row.course._id, code: row.course.code, name: row.course.name }))].map((course) => [String(course.id), course])).values()].map((course) => <option key={course.id} value={course.id}>{course.code} · {course.name}</option>)}</select></label>
        {selectedEligibleCourse && (courseSlots.length > 0 ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Component</th><th>Group</th><th>Day and time</th><th>Room</th><th>Remaining capacity</th></tr></thead><tbody>{courseSlots.map((slot) => <tr key={slot._id}><td>{slot.type}</td><td>{slot.groupNumber}</td><td>{slot.day} · {slot.startTime}–{slot.endTime}</td><td>{slot.room}</td><td>{slot.remainingCapacity}</td></tr>)}</tbody></table></div> : <p>No published teaching slots are available for this course.</p>)}
        {schedule.entries.filter((entry) => String(entry.courseId) === String(selectedEligibleCourse)).map((entry) => <div className="admin-form-grid" key={entry.slot._id}>
          <p className="admin-field">Change {entry.slot.type} · currently {entry.slot.groupNumber} · {entry.slot.day} {entry.slot.startTime}–{entry.slot.endTime}</p>
          <label className="admin-field">Available {entry.slot.type} slot<select value={selectedSlotByType[entry.slot.type] || ''} onChange={(event) => setSelectedSlotByType((current) => ({ ...current, [entry.slot.type]: event.target.value }))}><option value="">Choose a slot</option>{courseSlots.filter((slot) => slot.type === entry.slot.type && (slot.remainingCapacity > 0 || String(slot._id) === String(entry.slot._id))).map((slot) => <option key={slot._id} value={slot._id}>{slot.groupNumber} · {slot.day} {slot.startTime}–{slot.endTime} · {slot.remainingCapacity} seats</option>)}</select></label>
          <button className="admin-secondary" type="button" disabled={busy || !selectedSlotByType[entry.slot.type]} onClick={() => changeAssignedSlot(entry)}>Change slot</button>
        </div>)}
      </div>}
      {schedule && ['advisor', 'coordinator'].includes(user.role) && schedule.type === 'advising' && projectEligibility && <div className="admin-card">
        <h3>Bachelor Project</h3><p>{projectEligibility.eligible ? 'Eligible for the bachelor project.' : `Not eligible. ${projectEligibility.missingCourses.length + projectEligibility.missingEnglishCourses.length} required course(s) remain; ${projectEligibility.failedCourseCount} failed course(s) from semesters 1–6.`}</p>
        {projectEligibility.eligible && (['Winter', 'Spring'].includes(schedule.term?.season) ? <div className="admin-form-grid"><label className="admin-field">Project season<select value={projectSeasonValue} onChange={(event) => setProjectSeason(event.target.value)}><option value="">Choose season</option><option value="Winter">Winter</option><option value="Spring">Spring</option></select></label><button type="button" className="admin-primary" disabled={busy || !projectSeasonValue || projectSeasonValue !== schedule.term.season} onClick={addBachelorProject}>{schedule.bachelorProjectSeason ? 'Update project season' : 'Add bachelor project'}</button></div> : <p>The bachelor project can be added to a Winter or Spring term. This schedule is for {schedule.term?.season || 'an unspecified season'}.</p>)}
        <small>A bachelor student may take up to four additional courses with the project: at most two core courses and two humanities. Humanities include German courses, Seminar, Introduction to Management and Project Management. Additional courses follow the extra-hours approval and payment workflow.</small>
      </div>}
      {schedule && isStudent && schedule.status === 'processed' && <div className="schedule-calendar-panel" aria-label="Google Calendar actions">
        <span className="google-calendar-icon" aria-hidden="true"><svg viewBox="0 0 48 48"><path fill="#4285F4" d="M10 9h28a4 4 0 0 1 4 4v25a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V13a4 4 0 0 1 4-4z"/><path fill="#34A853" d="M6 18h36v20a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z"/><path fill="#188038" d="M6 18h9v24h-5a4 4 0 0 1-4-4z"/><path fill="#FBBC04" d="M15 18h27v9H15z"/><path fill="#EA4335" d="M10 6h5v15h-5zM33 6h5v15h-5z"/><path fill="#fff" d="M17 23h16a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3V26a3 3 0 0 1 3-3z"/><path fill="#4285F4" d="M19 27h4v10h-4zM25 27h7v3h-7zM25 31h6v3h-6zM25 35h7v2h-7z"/></svg></span>
        <div className="schedule-calendar-actions">
          <button type="button" className="admin-secondary" disabled={calendarBusy} onClick={connectCalendar}>{calendarBusy && calendarFeedback?.text.startsWith('Connecting') ? 'Connecting…' : 'Connect Google Calendar'}</button>
          <button type="button" className="admin-primary" disabled={calendarBusy} onClick={syncCalendar}>{calendarBusy && calendarFeedback?.text.startsWith('Syncing') ? 'Syncing…' : 'Sync processed schedule'}</button>
        </div>
      </div>}
      {schedule && isStudent && schedule.status === 'processed' && calendarFeedback && <div className={`admin-message calendar-feedback ${calendarFeedback.tone}`} role={calendarFeedback.tone === 'error' ? 'alert' : 'status'} aria-live="polite">{calendarBusy && <span className="calendar-spinner" aria-hidden="true" />}{calendarFeedback.text}{calendarFeedback.link && <a href={calendarFeedback.link} target="_blank" rel="noreferrer">Open first event in Google Calendar</a>}</div>}
    </form>
    {isCoordinator && <form className="admin-card admin-form" onSubmit={assignTemplate}>
      <h3>Assign a standard schedule</h3><p>Choose a normal student to create or replace their processed schedule from the published template for their major, semester and study group.</p>
      <div className="schedule-viewer-controls"><label className="admin-field">Normal student<select value={assignStudentId} onChange={(event) => setAssignStudentId(event.target.value)} required><option value="">Select student</option>{students.map((student) => <option key={student.id} value={student.id}>{student.fullName} · {student.studentId}</option>)}</select></label><label className="admin-field">Term<select value={termId} onChange={(event) => setTermId(event.target.value)} required>{terms.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.academicYear}</option>)}</select></label><label className="admin-field">Standard schedule group<select value={assignStudyGroup} onChange={(event) => setAssignStudyGroup(event.target.value)} required disabled={!assignmentGroups.length}><option value="">{assignmentGroups.length ? 'Select group' : 'No templates for this student and term'}</option>{assignmentGroups.map((group) => <option key={group} value={group}>{group}</option>)}</select></label><button className="admin-primary" disabled={busy || !assignStudentId || !assignStudyGroup}>Assign or reassign</button></div>
    </form>}
  </section>;
}
