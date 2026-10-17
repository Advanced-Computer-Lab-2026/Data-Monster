import React, { useCallback, useEffect, useState } from 'react';
import { schedulesApi, studentsApi } from '../services/api.js';
import AdvisorPreferencesPanel from './AdvisorPreferencesPanel.jsx';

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
  const [students, setStudents] = useState([]);
  const [assignStudentId, setAssignStudentId] = useState('');
  const [assignmentGroups, setAssignmentGroups] = useState([]);
  const [assignStudyGroup, setAssignStudyGroup] = useState('');
  const [schedule, setSchedule] = useState(null);
  const [swapOptions, setSwapOptions] = useState(null);
  const [preferenceNote, setPreferenceNote] = useState('');
  const [requestingEntry, setRequestingEntry] = useState('');
  const [eligibleCourses, setEligibleCourses] = useState([]);
  const [selectedEligibleCourse, setSelectedEligibleCourse] = useState('');
  const [courseSlots, setCourseSlots] = useState([]);
  const [selectedSlotByType, setSelectedSlotByType] = useState({});
  const [projectEligibility, setProjectEligibility] = useState(null);
  const [projectSeason, setProjectSeason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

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
        try { const { data: swapData } = await studentsApi.get(`/${encodeURIComponent(studentId)}/schedule/swap-options`, { params: { termId: data.schedule.term?._id } }); setSwapOptions(swapData); }
        catch { setSwapOptions(null); }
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

  const downloadSchedule = async () => {
    try {
      const response = await studentsApi.get(`/${encodeURIComponent(studentId)}/schedule/export`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data); const link = document.createElement('a'); link.href = url; link.download = `${user.studentId || 'student'}-processed-schedule.csv`; link.click(); URL.revokeObjectURL(url);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to download the processed schedule.'); }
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
    {['advisor', 'coordinator'].includes(user.role) && <AdvisorPreferencesPanel />}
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
    <form className="admin-card schedule-viewer" onSubmit={viewSchedule}>
      <h3>View a student's schedule</h3><div className="schedule-viewer-controls"><label className="admin-field">Student ID (not database ID)<input value={studentId} onChange={(e) => setStudentId(e.target.value)} required inputMode="numeric" pattern="[0-9]{2}-[0-9]{4,5}" title="Enter the student number, for example 61-20001." placeholder="e.g. 61-20001" /></label><button className="admin-primary" type="submit">View schedule</button></div>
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
      {schedule && isStudent && <div className="schedule-actions"><button type="button" className="admin-secondary" onClick={downloadSchedule}>Download processed schedule</button><button type="button" className="admin-secondary" onClick={() => window.print()}>Print schedule</button></div>}
      {schedule && isNormalStudent && swapOptions && <div className="admin-card swap-options"><h3>Eligible whole-schedule swap groups</h3><p>Only groups with the exact same subject set are shown.</p>{swapOptions.options.length ? swapOptions.options.map((option) => <article key={option.templateId}><strong>{option.destinationGroupNumber}</strong><span>{option.entries.map((entry) => `${entry.courseCode} ${entry.slot.type} ${entry.slot.groupNumber} · ${entry.slot.day} ${entry.slot.startTime}–${entry.slot.endTime}`).join(' | ')}</span></article>) : <p>No eligible destination group is available for this term.</p>}</div>}
    </form>
    {isCoordinator && <form className="admin-card admin-form" onSubmit={assignTemplate}>
      <h3>Assign a standard schedule</h3><p>Choose a normal student to create or replace their processed schedule from the published template for their major, semester and study group.</p>
      <div className="schedule-viewer-controls"><label className="admin-field">Normal student<select value={assignStudentId} onChange={(event) => setAssignStudentId(event.target.value)} required><option value="">Select student</option>{students.map((student) => <option key={student.id} value={student.id}>{student.fullName} · {student.studentId}</option>)}</select></label><label className="admin-field">Term<select value={termId} onChange={(event) => setTermId(event.target.value)} required>{terms.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.academicYear}</option>)}</select></label><label className="admin-field">Standard schedule group<select value={assignStudyGroup} onChange={(event) => setAssignStudyGroup(event.target.value)} required disabled={!assignmentGroups.length}><option value="">{assignmentGroups.length ? 'Select group' : 'No templates for this student and term'}</option>{assignmentGroups.map((group) => <option key={group} value={group}>{group}</option>)}</select></label><button className="admin-primary" disabled={busy || !assignStudentId || !assignStudyGroup}>Assign or reassign</button></div>
    </form>}
  </section>;
}
