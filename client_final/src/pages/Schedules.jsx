
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { calendarApi, schedulesApi, studentsApi } from '../services/api.js';

import AdvisorPreferencesPanel from './AdvisorPreferencesPanel.jsx';
import AdvisingDraftPanel from './AdvisingDraftPanel.jsx';
import AdvisingScheduleAssignment from './AdvisingScheduleAssignment.jsx';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const emptyEntry = () => ({ courseId: '', offeringId: '', slotId: '' });

function WeeklyCalendar({ schedule }) {
  if (!schedule) return null;
  return <div className="week-calendar" aria-label="Weekly student schedule">
    {days.map((day) => {
      const rows = schedule.entries.filter((entry) => entry.slot.day === day);
      return <section className="week-day" key={day}>
        <header><strong>{day}</strong>{rows.length ? <span>{rows.length} groups</span> : <span>Day off</span>}</header>
        {rows.sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime)).map((entry, index) => <article key={`${entry.courseCode}-${entry.slot.type}-${index}`}>
          <strong>{entry.slot.startTime}–{entry.slot.endTime}</strong>
          <span>{entry.courseCode} · {entry.courseName}</span>
          <small>{entry.slot.type} {entry.slot.groupNumber} · {entry.slot.room}</small>
        </article>)}
      </section>;
    })}
    {schedule.daysOff?.length > 0 && <p className="week-days-off">Days off: {schedule.daysOff.join(', ')}</p>}
  </div>;
}

function RegisteredCourseDetails({ schedule }) {
  const [selectedCode, setSelectedCode] = useState('');
  useEffect(() => { setSelectedCode(schedule?.entries?.[0]?.courseCode || ''); }, [schedule]);
  if (!schedule) return null;
  const courses = [...new Map(schedule.entries.map((entry) => [entry.courseCode, entry])).values()];
  const selected = courses.find((entry) => entry.courseCode === selectedCode);
  const sections = schedule.entries.filter((entry) => entry.courseCode === selectedCode);
  return <div className="registered-course-details">
    <h4>Registered courses · {schedule.totalCreditHours} total credit hours</h4>
    {schedule.bachelorProjectSeason && <p>Bachelor project · {schedule.bachelorProjectSeason}</p>}
    {schedule.additionalCourses?.length > 0 && <p>Additional courses: {schedule.additionalCourses.map((course) => course.code).join(', ')} · {schedule.additionalCoursesApprovalStatus === 'pending' ? 'extra-hours approval and payment pending' : schedule.additionalCoursesApprovalStatus}</p>}
    <div className="admin-form-grid">
      <label className="admin-field">Course<select value={selectedCode} onChange={(event) => setSelectedCode(event.target.value)}><option value="">Select a registered course</option>{courses.map((entry) => <option key={entry.courseCode} value={entry.courseCode}>{entry.courseCode} · {entry.courseName} · {entry.creditHours} credits</option>)}</select></label>
      {selected && <p className="admin-field">{selected.courseName}<strong>{selected.creditHours} credit hours</strong></p>}
    </div>
    {selected && <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Section</th><th>Group</th><th>Day and time</th><th>Room</th></tr></thead><tbody>{sections.map((entry) => <tr key={`${entry.courseCode}-${entry.slot.type}`}><td>{entry.slot.type}</td><td>{entry.slot.groupNumber}</td><td>{entry.slot.day} · {entry.slot.startTime}–{entry.slot.endTime}</td><td>{entry.slot.room}</td></tr>)}</tbody></table></div>}
  </div>;
}

export default function Schedules({ user }) {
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
  const scheduleViewerRef = useRef(null);
  const [swapOptions, setSwapOptions] = useState(null);
  const [preferenceNote, setPreferenceNote] = useState('');
  const [requestingEntry, setRequestingEntry] = useState('');
  const [eligibleCourses, setEligibleCourses] = useState([]);
  const [selectedEligibleCourse, setSelectedEligibleCourse] = useState('');
  const [courseSlots, setCourseSlots] = useState([]);
  const [selectedSlotByType, setSelectedSlotByType] = useState({});
  const [projectEligibility, setProjectEligibility] = useState(null);
  const [projectSeason, setProjectSeason] = useState('');
  const [swapRequests, setSwapRequests] = useState([]);
  const [openSwapRequests, setOpenSwapRequests] = useState([]);
  const [selectedSwapGroups, setSelectedSwapGroups] = useState([]);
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
    if (user.role !== 'advisingStudent' || !user.studentId) return undefined;
    let active = true;
    const refreshOwnSchedule = async () => {
      try {
        const { data } = await studentsApi.get(`/${encodeURIComponent(user.studentId)}/schedule`);
        if (!active) return;
        setStudentId(user.studentId);
        setSchedule(data.schedule);
        setMessage(`${data.student.fullName} · ${data.schedule.term?.name || ''} · ${data.schedule.status}`);
      } catch (error) {
        if (!active) return;
        setSchedule(null);
        if (error.response?.status === 404) setMessage('Your schedule will appear here when your advisor marks it ready for student review. This page checks for updates automatically.');
        else setMessage(error.response?.data?.message || 'Unable to load your schedule.');
      }
    };
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') refreshOwnSchedule(); };
    refreshOwnSchedule();
    const interval = window.setInterval(refreshWhenVisible, 5000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [user.role, user.studentId]);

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
      setMessage(`${data.message} · ${scheduleData.student.fullName} · ${scheduleData.schedule.totalCreditHours} credit hours`);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to assign the standard schedule.'); }
    finally { setBusy(false); }
  };

  const viewSchedule = async (event) => {
    event?.preventDefault(); setMessage(''); setSchedule(null);
    try {
      const { data } = await studentsApi.get(`/${encodeURIComponent(studentId)}/schedule`);
      setSchedule(data.schedule); setMessage(`${data.student.fullName} · ${data.schedule.term?.name || ''} · ${data.schedule.status}`);
      if (['advisor', 'coordinator'].includes(user.role) && data.schedule.type === 'advising') {
        const [eligibleData, projectData] = await Promise.all([
          schedulesApi.get(`/advising/${encodeURIComponent(studentId)}/eligible-courses`, { params: { termId: data.schedule.term?._id } }),
          schedulesApi.get(`/advising/${encodeURIComponent(studentId)}/bachelor-project-eligibility`)
        ]);
        setEligibleCourses(eligibleData.data.courses || []); setProjectEligibility(projectData.data);
      }
      if (isNormalStudent) {
        try {
          const path = `/${encodeURIComponent(studentId)}/schedule`;
          const [optionsResult, historyResult, openResult] = await Promise.all([
            studentsApi.get(`${path}/swap-options`, { params: { termId: data.schedule.term?._id } }),
            studentsApi.get(`${path}/swap-requests`),
            studentsApi.get(`${path}/swap-requests/open`, { params: { termId: data.schedule.term?._id } })
          ]);
          setSwapOptions(optionsResult.data);
          setSwapRequests(historyResult.data.requests || []);
          setOpenSwapRequests(openResult.data.requests || []);
          setSelectedSwapGroups([]);
        } catch { setSwapOptions(null); setSwapRequests([]); setOpenSwapRequests([]); }
      }
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load this schedule.'); }
  };

  const submitSlotRequest = async (entry) => {
    const key = `${entry.courseId}:${entry.slot._id}`; setRequestingEntry(key); setMessage('');
    try {
      await studentsApi.post(`/${encodeURIComponent(user.studentId)}/schedule/slot-change-requests`, { termId: schedule.term._id, courseId: entry.courseId, componentType: entry.slot.type, currentSlotId: entry.slot._id, preferenceNote });
      setMessage('Slot change request submitted. Your assigned slot was not changed.'); setPreferenceNote('');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to submit the slot change request.'); }
    finally { setRequestingEntry(''); }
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

  const removeAssignedSlot = async (entry) => {
    setBusy(true);
    try { await schedulesApi.delete(`/advising/${encodeURIComponent(studentId)}/slot`, { data: { termId: schedule.term._id, courseId: entry.courseId, componentType: entry.slot.type } }); setMessage('Assigned slot removed. The schedule is now a draft and must be reviewed again.'); await viewSchedule(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to remove the assigned slot.'); }
    finally { setBusy(false); }
  };

  const addBachelorProject = async () => {
    const season = projectSeason || schedule?.bachelorProjectSeason || schedule?.term?.season; if (!season) return; setBusy(true);
    try { const { data } = await schedulesApi.patch(`/advising/${encodeURIComponent(studentId)}/bachelor-project`, { termId: schedule.term._id, season }); setMessage(data.message); await viewSchedule(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to add the bachelor project.'); }
    finally { setBusy(false); }
  };

  const refreshSwapRequests = async () => {
    if (!isNormalStudent || !studentId) return;
    const path = `/${encodeURIComponent(studentId)}/schedule`;
    const [historyResult, openResult] = await Promise.all([
      studentsApi.get(`${path}/swap-requests`),
      studentsApi.get(`${path}/swap-requests/open`, { params: { termId: schedule?.term?._id } })
    ]);
    setSwapRequests(historyResult.data.requests || []);
    setOpenSwapRequests(openResult.data.requests || []);
  };

  const submitSwapRequest = async () => {
    if (!selectedSwapGroups.length || !schedule?.term?._id) return;
    setBusy(true); setMessage('');
    try {
      await studentsApi.post(`/${encodeURIComponent(studentId)}/schedule/swap-requests`, { termId: schedule.term._id, desiredGroups: selectedSwapGroups });
      setMessage('Whole-schedule swap request submitted.');
      setSelectedSwapGroups([]);
      await refreshSwapRequests();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to submit the swap request.'); }
    finally { setBusy(false); }
  };

  const completeSwapRequest = async (requestId) => {
    setBusy(true); setMessage('');
    try {
      await studentsApi.post(`/${encodeURIComponent(studentId)}/schedule/swap-requests/${requestId}/complete`);
      setMessage('Whole-schedule swap completed.');
      await viewSchedule();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to complete the swap request.'); }
    finally { setBusy(false); }
  };

  const withdrawSwapRequest = async (requestId) => {
    setBusy(true); setMessage('');
    try {
      await studentsApi.patch(`/${encodeURIComponent(studentId)}/schedule/swap-requests/${requestId}/withdraw`);
      setMessage('Whole-schedule swap request withdrawn.');
      await refreshSwapRequests();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to withdraw the swap request.'); }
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
  const projectSeasonValue = projectSeason || schedule?.bachelorProjectSeason || (['Winter', 'Spring'].includes(schedule?.term?.season) ? schedule.term.season : '');

  return <section className="schedule-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">WEEKLY SCHEDULE</span><h2>Student schedule</h2><p>View the current schedule as a weekly calendar, including days off.</p></div></div>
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
      {entries.map((entry, index) => {
        const available = termOfferings.filter((offering) => !entry.courseId || String(offering.course?._id) === String(entry.courseId));
        const selectedOffering = offerings.find((offering) => offering._id === entry.offeringId);
        return <fieldset className="admin-slot" key={index}><legend>Course {index + 1}</legend>
          <div className="admin-form-grid">
            <label className="admin-field">Published offering<select value={entry.offeringId} onChange={(e) => changeEntry(index, 'offeringId', e.target.value)}><option value="">Select offering</option>{available.map((offering) => <option key={offering._id} value={offering._id}>{offering.course?.code} · {offering.course?.name}</option>)}</select></label>
            <label className="admin-field">Lecture / tutorial / lab group<select value={entry.slotId} onChange={(e) => changeEntry(index, 'slotId', e.target.value)} disabled={!selectedOffering}><option value="">Select group</option>{selectedOffering?.slots?.map((slot) => <option key={slot._id} value={slot._id}>{slot.type} {slot.groupNumber} · {slot.day} {slot.startTime}–{slot.endTime} · {slot.room}</option>)}</select></label>
          </div><button type="button" className="admin-remove" onClick={() => setEntries((current) => current.filter((_, i) => i !== index))} aria-label="Remove course">Remove</button>
        </fieldset>;
      })}
      <button className="admin-primary" disabled={busy || !entries.length}>Save template</button>
      {templates.length > 0 && <p>Existing template loaded.</p>}
    </form>}
    <form className="admin-card schedule-viewer" ref={scheduleViewerRef} onSubmit={viewSchedule}>
      <h3>View a student's schedule</h3><div className="schedule-viewer-controls">{['advisor', 'coordinator'].includes(user.role) && <label className="admin-field">Find student<input value={viewStudentSearch} onChange={(event) => setViewStudentSearch(event.target.value)} placeholder="Search name or ID, e.g. Farida or 61-2401" /></label>}<label className="admin-field">{['advisor', 'coordinator'].includes(user.role) ? 'Student' : 'Student ID'}{['advisor', 'coordinator'].includes(user.role) ? <select value={viewableStudents.find((student) => student.studentId === studentId)?.id || ''} onChange={(event) => {
        const selected = viewableStudents.find((student) => student.id === event.target.value);
        setStudentId(selected?.studentId || ''); setSchedule(null); setMessage('');
      }} required><option value="">Select a student</option>{viewableStudents.filter((student) => `${student.fullName} ${student.studentId}`.toLowerCase().includes(viewStudentSearch.trim().toLowerCase())).map((student) => <option key={student.id} value={student.id}>{student.fullName} · {student.studentId}{user.role === 'coordinator' ? ` · ${student.studentType === 'normal' ? 'Normal' : 'Advising'}` : ''}</option>)}</select> : <input value={studentId} onChange={(e) => setStudentId(e.target.value)} required inputMode="numeric" pattern="[0-9]{2}-[0-9]{4,5}" title="Enter the student number, for example 61-20001." placeholder="e.g. 61-20001" />}</label><button className="admin-primary" type="submit">View schedule</button></div>
      {schedule && <p><strong>Schedule status:</strong> {schedule.status} · {schedule.type === 'advising' ? 'Advising draft' : 'Standard schedule'}{schedule.term?.name ? ` · ${schedule.term.name}` : ''}</p>}
      <WeeklyCalendar schedule={schedule} />
      <RegisteredCourseDetails schedule={schedule} />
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
      {schedule && user.role === 'advisingStudent' && schedule.status === 'readyForStudentReview' && <div className="admin-card">
        <h3>Request a slot change</h3><p>Your advisor must process the request. This does not change your assigned schedule. Requests are available before the advising deadline{schedule.term?.advisingDeadline ? ` (${new Date(schedule.term.advisingDeadline).toLocaleDateString()})` : ''}.</p>
        <label className="admin-field">Optional preference note<input maxLength={500} value={preferenceNote} onChange={(event) => setPreferenceNote(event.target.value)} placeholder="Preferred group or day" /></label>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Course</th><th>Component</th><th>Current slot</th><th>Request</th></tr></thead><tbody>{schedule.entries.map((entry) => <tr key={`${entry.courseId}-${entry.slot._id}`}><td>{entry.courseCode} · {entry.courseName}</td><td>{entry.slot.type}</td><td>{entry.slot.groupNumber} · {entry.slot.day} {entry.slot.startTime}–{entry.slot.endTime}</td><td><button type="button" className="admin-secondary" disabled={!!requestingEntry || (schedule.slotChangeRequests || []).some((request) => request.status === 'pending' && String(request.course) === String(entry.courseId) && request.componentType === entry.slot.type)} onClick={() => submitSlotRequest(entry)}>{requestingEntry === `${entry.courseId}:${entry.slot._id}` ? 'Submitting…' : 'Request change'}</button></td></tr>)}</tbody></table></div>
        {(schedule.slotChangeRequests || []).length > 0 && <p>Requests: {schedule.slotChangeRequests.map((request) => `${request.componentType} · ${request.status}`).join(' | ')}</p>}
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
      {schedule && isStudent && <>{schedule.status === 'processed' && calendarFeedback && <div className={`admin-message calendar-feedback ${calendarFeedback.tone}`} role={calendarFeedback.tone === 'error' ? 'alert' : 'status'} aria-live="polite">{calendarBusy && <span className="calendar-spinner" aria-hidden="true" />}{calendarFeedback.text}{calendarFeedback.link && <a href={calendarFeedback.link} target="_blank" rel="noreferrer">Open first event in Google Calendar</a>}</div>}<div className="schedule-actions">{schedule.status === 'processed' && <button type="button" className="admin-secondary" onClick={downloadSchedule}>Download processed schedule</button>}<button type="button" className="admin-secondary" onClick={() => window.print()}>Print schedule</button>{schedule.status === 'processed' && <><button type="button" className="admin-secondary" disabled={calendarBusy} onClick={connectCalendar}>{calendarBusy && calendarFeedback?.text.startsWith('Connecting') ? 'Connecting…' : 'Connect Google Calendar'}</button><button type="button" className="admin-primary" disabled={calendarBusy} onClick={syncCalendar}>{calendarBusy && calendarFeedback?.text.startsWith('Syncing') ? 'Syncing…' : 'Sync processed schedule'}</button></>}</div></>}
      {schedule && isNormalStudent && swapOptions && <div className="admin-card swap-options">
        <h3>Whole-schedule swap</h3>
        <p>Select one or more eligible destination groups, then submit one active request.</p>
        {swapOptions.options.length ? <>
          {swapOptions.options.map((option) => <label className="admin-field" key={option.templateId}>
            <span><input type="checkbox" checked={selectedSwapGroups.includes(option.destinationGroupNumber)} onChange={(event) => setSelectedSwapGroups((current) => event.target.checked ? [...current, option.destinationGroupNumber] : current.filter((group) => group !== option.destinationGroupNumber))} /> {option.destinationGroupNumber}</span>
            <small>{option.entries.map((entry) => `${entry.courseCode} ${entry.slot.type} ${entry.slot.groupNumber} · ${entry.slot.day} ${entry.slot.startTime}–${entry.slot.endTime} · ${entry.slot.room}`).join(' | ')}</small>
          </label>)}
          <button type="button" className="admin-primary" disabled={busy || !selectedSwapGroups.length} onClick={submitSwapRequest}>Submit swap request</button>
        </> : <p>No eligible destination group is available for this term.</p>}
      </div>}
      {schedule && isNormalStudent && <div className="admin-card swap-options">
        <h3>Eligible open swap requests</h3>
        {openSwapRequests.length ? openSwapRequests.map((request) => <article key={request.id}>
          <strong>Current group: {request.currentGroup}</strong>
          <span>Desired groups: {request.desiredGroups.join(', ')}</span>
          <small>{request.currentSchedule.map((entry) => `${entry.courseCode} ${entry.slot.type} ${entry.slot.groupNumber} · ${entry.slot.day} ${entry.slot.startTime}–${entry.slot.endTime} · ${entry.slot.room}`).join(' | ')}</small>
          <button type="button" className="admin-primary" disabled={busy} onClick={() => completeSwapRequest(request.id)}>Complete this swap</button>
        </article>) : <p>No open swap request matches your current group and exact course set.</p>}
      </div>}
      {schedule && isNormalStudent && <div className="admin-card swap-options">
        <h3>My swap requests</h3>
        {swapRequests.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Current group</th><th>Desired groups</th><th>Term</th><th>Status</th><th>Action</th></tr></thead><tbody>{swapRequests.map((request) => <tr key={request.id}><td>{request.currentGroup}</td><td>{request.desiredGroups.join(', ')}</td><td>{request.term?.name}</td><td>{request.status}</td><td>{request.status === 'Open' ? <button type="button" className="admin-secondary" disabled={busy} onClick={() => withdrawSwapRequest(request.id)}>Withdraw</button> : '—'}</td></tr>)}</tbody></table></div> : <p>You have not submitted a swap request.</p>}
      </div>}
    </form>
    {isCoordinator && <form className="admin-card admin-form" onSubmit={assignTemplate}>
      <h3>Assign a standard schedule</h3><p>Choose a normal student to create or replace their processed schedule from the published template for their major, semester and study group.</p>
      <div className="schedule-viewer-controls"><label className="admin-field">Normal student<select value={assignStudentId} onChange={(event) => setAssignStudentId(event.target.value)} required><option value="">Select student</option>{students.map((student) => <option key={student.id} value={student.id}>{student.fullName} · {student.studentId}</option>)}</select></label><label className="admin-field">Term<select value={termId} onChange={(event) => setTermId(event.target.value)} required>{terms.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.academicYear}</option>)}</select></label><label className="admin-field">Standard schedule group<select value={assignStudyGroup} onChange={(event) => setAssignStudyGroup(event.target.value)} required disabled={!assignmentGroups.length}><option value="">{assignmentGroups.length ? 'Select group' : 'No templates for this student and term'}</option>{assignmentGroups.map((group) => <option key={group} value={group}>{group}</option>)}</select></label><button className="admin-primary" disabled={busy || !assignStudentId || !assignStudyGroup}>Assign or reassign</button></div>
    </form>}
  </section>;
}
