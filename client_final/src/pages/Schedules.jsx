import React, { useCallback, useEffect, useState } from 'react';
import { coordinatorApi, schedulesApi, studentsApi } from '../services/api.js';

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

export default function Schedules({ user }) {
  const isCoordinator = user.role === 'coordinator';
  const [terms, setTerms] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [termId, setTermId] = useState('');
  const [major, setMajor] = useState('CS');
  const [semester, setSemester] = useState('1');
  const [studyGroup, setStudyGroup] = useState('');
  const [entries, setEntries] = useState([emptyEntry()]);
  const [studentId, setStudentId] = useState(user.id || '');
  const [schedule, setSchedule] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const loadOptions = useCallback(async () => {
    if (!isCoordinator) return;
    try {
      const { data } = await schedulesApi.get('/options');
      setTerms(data.terms); setOfferings(data.offerings);
      setTermId((current) => current || data.terms[0]?._id || '');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load schedule options.'); }
  }, [isCoordinator]);
  useEffect(() => { loadOptions(); }, [loadOptions]);

  const loadTemplate = async () => {
    if (!termId || !studyGroup.trim()) { setMessage('Select a term and enter a study group to load its template.'); return; }
    try {
      const { data } = await schedulesApi.get('/templates', { params: { major, semester, studyGroup, termId } });
      const found = data.templates[0];
      setEntries(found?.entries.map((entry) => ({ courseId: entry.course?._id, offeringId: entry.offering?._id, slotId: entry.slot })) || [emptyEntry()]);
      setTemplates(data.templates); setMessage(found ? 'Template loaded for editing.' : 'No template exists for this group yet.');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load template.'); }
  };

  const saveTemplate = async (event) => {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      await schedulesApi.put('/templates', { major, semester: Number(semester), studyGroup, termId, entries: entries.filter((entry) => entry.courseId && entry.offeringId && entry.slotId) });
      setMessage('Standard schedule template saved.'); await loadTemplate();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to save template.'); }
    finally { setBusy(false); }
  };

  const viewSchedule = async (event) => {
    event?.preventDefault(); setMessage(''); setSchedule(null);
    try {
      const { data } = await studentsApi.get(`/${encodeURIComponent(studentId)}/schedule`);
      setSchedule(data.schedule); setMessage(`${data.student.fullName} · ${data.schedule.term?.name || ''} · ${data.schedule.status}`);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load this schedule.'); }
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

  return <section className="schedule-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">WEEKLY SCHEDULE</span><h2>Student schedule</h2><p>View the current schedule as a weekly calendar, including days off.</p></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    {isCoordinator && <form className="admin-card admin-form admin-template" onSubmit={saveTemplate}>
      <h3>Standard schedule templates</h3><p>Create or update the standard student timetable for a major, semester, study group and term. Published offerings only.</p>
      <div className="admin-form-grid">
        <label className="admin-field">Major<select value={major} onChange={(e) => setMajor(e.target.value)}><option>CS</option><option>DMET</option></select></label>
        <label className="admin-field">Semester<select value={semester} onChange={(e) => setSemester(e.target.value)}>{Array.from({ length: 10 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}</select></label>
        <label className="admin-field">Study group<input value={studyGroup} onChange={(e) => setStudyGroup(e.target.value)} required placeholder="e.g. 1" /></label>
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
      <button className="admin-primary" disabled={busy || !termOfferings.length}>Save template</button>
      {templates.length > 0 && <p>Existing template loaded.</p>}
    </form>}
    <form className="admin-card schedule-viewer" onSubmit={viewSchedule}>
      <h3>View a student's schedule</h3><div className="schedule-viewer-controls"><label className="admin-field">Student ID<input value={studentId} onChange={(e) => setStudentId(e.target.value)} required placeholder="Your ID, or a student's ID" /></label><button className="admin-primary">View schedule</button></div>
      <WeeklyCalendar schedule={schedule} />
    </form>
  </section>;
}
