import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { schedulesApi, studentsApi } from '../services/api.js';

const emptyEntry = () => ({ courseId: '', offeringId: '', slotId: '' });

export default function AdvisingScheduleAssignment() {
  const [students, setStudents] = useState([]);
  const [studentId, setStudentId] = useState('');
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState('');
  const [offerings, setOfferings] = useState([]);
  const [assignedEntries, setAssignedEntries] = useState([]);
  const [pendingEntry, setPendingEntry] = useState(emptyEntry);
  const [blockingIssues, setBlockingIssues] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const loadStudents = useCallback(async () => {
    try {
      const { data } = await studentsApi.get('/advising-roster');
      const rows = data.students || [];
      setStudents(rows);
      setStudentId((current) => rows.some((student) => String(student.id) === String(current)) ? current : rows[0]?.id || '');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Could not load advising students.');
    }
  }, []);

  useEffect(() => {
    loadStudents();
    const timer = window.setInterval(loadStudents, 15000);
    return () => window.clearInterval(timer);
  }, [loadStudents]);

  const loadOptions = useCallback(async () => {
    if (!studentId) return;
    try {
      const { data } = await schedulesApi.get('/advising-assignment-options', { params: { studentId, ...(termId ? { termId } : {}) } });
      setTerms(data.terms || []);
      setOfferings(data.offerings || []);
      if (!termId) {
        const draftTermId = data.draft?.term?._id || data.draft?.term;
        const preferredTerm = (data.terms || []).find((term) => String(term._id) === String(draftTermId));
        const firstTermWithOfferings = (data.terms || []).find((term) => (data.offerings || []).some((offering) => String(offering.term?._id) === String(term._id)));
        const selectedTerm = preferredTerm || firstTermWithOfferings;
        if (selectedTerm) setTermId(selectedTerm._id);
      } else {
        setAssignedEntries((data.draft?.entries || []).map((entry) => ({ courseId: String(entry.course), offeringId: String(entry.offering), slotId: String(entry.slot) })));
        setBlockingIssues(data.blockingIssues || []);
      }
      setMessage('');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Could not load published course groups.');
    }
  }, [studentId, termId]);

  useEffect(() => { loadOptions(); }, [loadOptions]);

  const termOfferings = useMemo(() => offerings.filter((item) => String(item.term?._id || item.term) === String(termId)), [offerings, termId]);
  const missingRequirements = useMemo(() => blockingIssues.map((issue) => {
    const match = String(issue).match(/^(.+?) is missing a (lecture|tutorial|lab) group$/i);
    return match ? { courseCode: match[1].trim().toUpperCase(), component: match[2].toLowerCase() } : null;
  }).filter(Boolean), [blockingIssues]);
  const missingCourseCodes = useMemo(() => new Set(missingRequirements.map((item) => item.courseCode)), [missingRequirements]);
  const courses = useMemo(() => [...new Map(termOfferings
    .filter((offering) => missingCourseCodes.has(String(offering.course?.code || '').toUpperCase()))
    .map((offering) => [String(offering.course?._id), offering.course])).values()].filter(Boolean), [termOfferings, missingCourseCodes]);
  const selectedOffering = termOfferings.find((offering) => String(offering._id) === String(pendingEntry.offeringId));
  const availableOfferings = termOfferings.filter((offering) => String(offering.course?._id) === String(pendingEntry.courseId));
  const selectedCourseCode = courses.find((course) => String(course._id) === String(pendingEntry.courseId))?.code?.toUpperCase();
  const missingComponentsForCourse = new Set(missingRequirements.filter((item) => item.courseCode === selectedCourseCode).map((item) => item.component));

  const assignedLabels = assignedEntries.map((entry) => {
    const offering = termOfferings.find((item) => String(item._id) === String(entry.offeringId));
    const slot = offering?.slots?.find((item) => String(item._id) === String(entry.slotId));
    return { key: `${entry.offeringId}:${entry.slotId}`, label: `${offering?.course?.code || 'Course'} · ${slot?.type || 'Group'} ${slot?.groupNumber || ''}${slot ? ` · ${slot.day} ${slot.startTime}–${slot.endTime}` : ''}` };
  });

  const saveOneGroup = async () => {
    if (!studentId || !termId || !pendingEntry.courseId || !pendingEntry.offeringId || !pendingEntry.slotId) {
      setMessage('Choose one missing course and teaching group first.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const nextEntries = [...assignedEntries, pendingEntry];
      const { data } = await schedulesApi.put(`/students/${studentId}`, { termId, entries: nextEntries });
      setAssignedEntries(nextEntries);
      setBlockingIssues(data.schedule?.blockingIssues || []);
      setPendingEntry(emptyEntry());
      setMessage(data.schedule?.blockingIssues?.length ? 'Group saved. The remaining missing groups are listed below.' : 'Group saved. All required schedule groups are now assigned.');
      await loadOptions();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Could not save this teaching group.');
    } finally {
      setBusy(false);
    }
  };

  return <section className="admin-card admin-form advising-assignment">
    <div className="admin-heading"><div><span className="admin-eyebrow">ADVISING</span><h3>Assign missing teaching groups</h3><p>Add one missing lecture, tutorial, or lab group at a time. The list updates after each save.</p></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="admin-form-grid">
      <label className="admin-field">Advising student<select value={studentId} onChange={(event) => { setStudentId(event.target.value); setTermId(''); setAssignedEntries([]); setBlockingIssues([]); setPendingEntry(emptyEntry()); }}><option value="">Select student</option>{students.map((student) => <option key={student.id} value={student.id}>{student.fullName} · {student.studentId}</option>)}</select></label>
      <label className="admin-field">Academic term<select value={termId} onChange={(event) => { setTermId(event.target.value); setAssignedEntries([]); setBlockingIssues([]); setPendingEntry(emptyEntry()); }}><option value="">Select term</option>{terms.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.academicYear}</option>)}</select></label>
    </div>
    {termId && <>
      <div className="advising-assignment-summary">
        <section><h4>Assigned groups <span>{assignedLabels.length}</span></h4>{assignedLabels.length ? <ul>{assignedLabels.map((entry) => <li key={entry.key}>{entry.label}</li>)}</ul> : <p>No groups assigned yet.</p>}</section>
        <section><h4>Still missing <span>{blockingIssues.length}</span></h4>{blockingIssues.length ? <ul>{blockingIssues.map((issue, index) => <li key={`${issue}-${index}`}>{issue}</li>)}</ul> : <p>{assignedEntries.length ? 'All required groups are assigned.' : 'Choose a student and term to check required groups.'}</p>}</section>
      </div>
      {blockingIssues.length > 0 && <fieldset className="admin-slot"><legend>Add one teaching group</legend><div className="admin-form-grid">
        <label className="admin-field">Missing course<select value={pendingEntry.courseId} onChange={(event) => setPendingEntry({ courseId: event.target.value, offeringId: '', slotId: '' })}><option value="">Select a missing course</option>{courses.map((course) => <option key={course._id} value={course._id}>{course.code} · {course.name}</option>)}</select></label>
        <label className="admin-field">Published offering<select value={pendingEntry.offeringId} disabled={!pendingEntry.courseId} onChange={(event) => setPendingEntry((current) => ({ ...current, offeringId: event.target.value, slotId: '' }))}><option value="">Select offering</option>{availableOfferings.map((offering) => <option key={offering._id} value={offering._id}>{offering.course?.code} · {offering.term?.name}</option>)}</select></label>
        <label className="admin-field">Missing component group<select value={pendingEntry.slotId} disabled={!selectedOffering} onChange={(event) => setPendingEntry((current) => ({ ...current, slotId: event.target.value }))}><option value="">Select group</option>{selectedOffering?.slots.map((slot) => {
          const remaining = Math.max(0, Number(slot.maximumCapacity) - Number(slot.assignedStudentCount));
          const stillMissing = missingComponentsForCourse.has(String(slot.type).toLowerCase());
          return stillMissing && <option key={slot._id} value={slot._id} disabled={remaining < 1}>{slot.type} {slot.groupNumber} · {slot.day} {slot.startTime}–{slot.endTime} · {remaining} seats left</option>;
        })}</select></label>
      </div><button type="button" className="admin-primary" disabled={busy || !pendingEntry.courseId || !pendingEntry.offeringId || !pendingEntry.slotId} onClick={saveOneGroup}>{busy ? 'Saving…' : 'Save this group'}</button></fieldset>}
    </>}
  </section>;
}
