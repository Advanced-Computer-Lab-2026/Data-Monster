import React, { useCallback, useEffect, useState } from 'react';
import { advisorApi, preferencesApi, schedulesApi, studentsApi } from '../services/api.js';
import { KIND_LABELS, describeItem } from './SchedulingPreferences.jsx';
import { getPeriodLimitIssues } from '../utils/schedulePeriods.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';

export default function AdvisingDraftPanel({ onScheduleUpdated, canProcessSchedule = false, canRequestMandatoryRemoval = false }) {
  const { requestConfirmation } = useConfirmation();
  const [students, setStudents] = useState([]);
  const [terms, setTerms] = useState([]);
  const [studentId, setStudentId] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [termId, setTermId] = useState('');
  const [options, setOptions] = useState(null);
  const [selections, setSelections] = useState({});
  const [optionalSelections, setOptionalSelections] = useState([]);
  const [projectSeason, setProjectSeason] = useState('');
  const [additionalIds, setAdditionalIds] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [removalCourseId, setRemovalCourseId] = useState('');
  const [removalReasonType, setRemovalReasonType] = useState('firstMakeup');
  const [removalReason, setRemovalReason] = useState('');
  const [processed, setProcessed] = useState(null);
  const [reopenReason, setReopenReason] = useState('');
  const [draftEditorOpen, setDraftEditorOpen] = useState(false);

  useEffect(() => {
    if (!draftEditorOpen) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setDraftEditorOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [draftEditorOpen]);

  useEffect(() => {
    Promise.all([studentsApi.get('/advising-roster'), preferencesApi.get('/terms')])
      .then(([roster, termData]) => {
        setStudents(roster.data.students || []);
        setStudentId(roster.data.students?.[0]?.id || '');
        setTerms(termData.data.terms || []);
        setTermId(termData.data.terms?.[0]?.id || '');
      })
      .catch((error) => setMessage(error.response?.data?.message || 'Unable to load advising students and terms.'));
  }, []);

  const load = useCallback(async () => {
    if (!studentId || !termId) { setOptions(null); return; }
    try {
      const { data } = await schedulesApi.get(`/advising/${encodeURIComponent(studentId)}/options`, { params: { termId } });
      setOptions(data);
      const saved = data.draft;
      const next = {};
      for (const course of data.mandatoryCourses) {
        const entry = saved?.entries?.find((item) => String(item.course?._id || item.course) === String(course._id));
        const offering = course.offerings.find((item) => String(item._id) === String(entry?.offering)) || course.offerings[0];
        if (!offering) continue;
        for (const type of [...new Set(offering.slots.map((slot) => slot.type))]) {
          const matching = offering.slots.filter((slot) => slot.type === type);
          const assignedEntry = saved?.entries?.find((item) => String(item.course?._id || item.course) === String(course._id) && offering.slots.some((slot) => String(slot._id) === String(item.slot) && slot.type === type));
          const selected = matching.find((slot) => String(slot._id) === String(assignedEntry?.slot)) || matching[0];
          if (selected) next[`${course._id}:${type}`] = { courseId: course._id, offeringId: offering._id, slotId: selected._id, type };
        }
      }
      setSelections(next);
      const mandatoryIds = new Set(data.mandatoryCourses.map((course) => String(course._id)));
      setOptionalSelections((saved?.entries || []).filter((entry) => !mandatoryIds.has(String(entry.course?._id || entry.course))).map((entry) => ({
        courseId: String(entry.course?._id || entry.course),
        offeringId: String(entry.offering?._id || entry.offering),
        slotId: String(entry.slot)
      })).concat((saved?.pendingCourseIds || []).map((id) => ({ courseId: String(id), offeringId: '', slotId: '' }))));
      setProjectSeason(data.bachelorProject.eligible ? (saved?.bachelorProjectSeason || '') : '');
      setAdditionalIds((saved?.additionalCourseIds || []).map(String));
      setMessage('');
    } catch (error) { setOptions(null); setMessage(error.response?.data?.message || 'Unable to load advising draft options.'); }
  }, [studentId, termId]);
  useEffect(() => { load(); }, [load]);

  // Req 82: show the processed schedule (if any) so it can be reopened with a reason.
  const loadProcessed = useCallback(async () => {
    if (!studentId || !termId) { setProcessed(null); return; }
    try {
      const { data } = await schedulesApi.get(`/advising/${encodeURIComponent(studentId)}/processed`, { params: { termId } });
      setProcessed(data);
    } catch { setProcessed(null); }
  }, [studentId, termId]);
  useEffect(() => { loadProcessed(); }, [loadProcessed]);

  const refreshPreferences = useCallback(async () => {
    if (!studentId || !termId) return;
    try {
      const { data } = await preferencesApi.get(`/students/${encodeURIComponent(studentId)}`, { params: { termId } });
      const preferences = data.submitted
        ? { submitted: true, ...data.preferences, items: data.preferences?.items || [] }
        : { submitted: false, lastUpdatedAt: null, note: '', items: [] };
      setOptions((current) => current && String(current.student.id) === String(studentId)
        ? { ...current, preferences }
        : current);
    } catch { /* A later focus or interval refresh will retry. */ }
  }, [studentId, termId]);

  useEffect(() => {
    if (!studentId || !termId) return undefined;
    const onFocus = () => { if (document.visibilityState === 'visible') refreshPreferences(); };
    refreshPreferences();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshPreferences();
    }, 5000);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refreshPreferences]);

  const updateSelection = (course, type, slotId) => {
    const offering = course.offerings.find((item) => item.slots.some((slot) => String(slot._id) === String(slotId)));
    setSelections((current) => ({ ...current, [`${course._id}:${type}`]: { courseId: course._id, offeringId: offering?._id, slotId, type } }));
  };
  const toggleAdditional = (id) => setAdditionalIds((current) => current.includes(id) ? current.filter((value) => value !== id) : current.length < 4 ? [...current, id] : current);
  const updateOptionalSelection = (index, field, value) => setOptionalSelections((current) => current.map((item, itemIndex) => {
    if (itemIndex !== index) return item;
    if (field === 'courseId') return { courseId: value, offeringId: '', slotId: '' };
    if (field === 'offeringId') return { ...item, offeringId: value, slotId: '' };
    return { ...item, [field]: value };
  }));
  const save = async () => {
    if (!options) return;
    setBusy(true); setMessage('');
    try {
      const entries = [
        ...Object.values(selections).filter((entry) => entry.offeringId && entry.slotId),
        ...optionalSelections.filter((entry) => entry.courseId && entry.offeringId && entry.slotId)
      ].map(({ courseId, offeringId, slotId }) => ({ courseId, offeringId, slotId }));
      const periodOfferings = [
        ...(options.mandatoryCourses || []).flatMap((course) => course.offerings || []),
        ...(options.availableCourses || []).flatMap((course) => course.offerings || [])
      ];
      const periodIssues = getPeriodLimitIssues(entries, periodOfferings);
      if (periodIssues.length) { setMessage(periodIssues.join(' ')); return; }
      const scheduledIds = new Set(entries.map((entry) => String(entry.courseId)));
      const pendingCourseIds = [...new Set(optionalSelections.filter((entry) => entry.courseId && !entry.slotId && !scheduledIds.has(String(entry.courseId))).map((entry) => entry.courseId))];
      const { data } = await schedulesApi.put(`/advising/${encodeURIComponent(studentId)}/draft`, { termId, entries, mandatoryCourseIds: options.mandatoryCourses.map((course) => course._id), bachelorProjectSeason: projectSeason || undefined, additionalCourseIds: additionalIds, pendingCourseIds });
      const blockers = data.schedule.blockingIssues || [];
      await load();
      setMessage(`${data.message}. Status: ${data.schedule.status}.${data.schedule.isComplete === false ? ' The draft is incomplete; you can continue editing it later.' : ''}${blockers.length ? ` Blocking issues: ${blockers.join('; ')}` : ''}${data.schedule.additionalCoursesApprovalStatus === 'pending' ? ' Additional courses need extra-hours approval and payment before the schedule can proceed.' : ''}`);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to save the advising draft.'); }
    finally { setBusy(false); }
  };

  const markReadyForStudent = async () => {
    if (!options?.draft) return;
    setBusy(true); setMessage('');
    try {
      const { data } = await schedulesApi.patch(`/students/${encodeURIComponent(studentId)}/ready-for-review`, { termId });
      await load();
      setMessage(data.message);
      if (onScheduleUpdated) await onScheduleUpdated(studentId, termId);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to mark this schedule ready for student review.'); }
    finally { setBusy(false); }
  };
  const processSchedule = async () => {
    if (!options?.draft || options.draft.status !== 'readyForStudentReview') return;
    setBusy(true); setMessage('');
    try {
      const { data } = await schedulesApi.patch(`/students/${encodeURIComponent(studentId)}/process`, { termId });
      await Promise.all([load(), loadProcessed()]);
      setMessage(`${data.message}. The student can now view and download the final schedule.`);
      if (onScheduleUpdated) await onScheduleUpdated(studentId, termId);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to process this advising schedule.'); }
    finally { setBusy(false); }
  };
  const reopenSchedule = async (event) => {
    event.preventDefault();
    if (!reopenReason.trim()) { setMessage('Enter a reason before reopening the processed schedule.'); return; }
    setBusy(true); setMessage('');
    try {
      const { data } = await schedulesApi.patch(`/advising/${encodeURIComponent(studentId)}/reopen`, { termId, reason: reopenReason });
      setReopenReason('');
      await Promise.all([load(), loadProcessed()]);
      setMessage(`${data.message}. The student cannot see it until it is marked Ready for Student Review again.`);
      if (onScheduleUpdated) await onScheduleUpdated(studentId, termId);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to reopen the processed schedule.'); }
    finally { setBusy(false); }
  };
  const removeOptionalCourse = (index) => {
    const courseId = optionalSelections[index]?.courseId;
    const savedIds = new Set([...(options?.draft?.entries || []).map((entry) => String(entry.course?._id || entry.course)), ...(options?.draft?.pendingCourseIds || []).map(String)]);
    const course = options?.availableCourses?.find((item) => String(item._id) === String(courseId));
    requestConfirmation({ action: 'remove', itemName: course ? `${course.code} · ${course.name} from the draft` : 'this course from the draft', successMessage: `${course?.code || 'Course'} removed from the draft.`, onConfirm: async () => {
      if (!courseId || !savedIds.has(String(courseId))) {
        setOptionalSelections((current) => current.filter((_, itemIndex) => itemIndex !== index));
        return;
      }
      setBusy(true); setMessage('');
      try {
        const { data } = await schedulesApi.delete(`/advising/${encodeURIComponent(studentId)}/draft/courses/${encodeURIComponent(courseId)}`, { params: { termId } });
        setOptionalSelections((current) => current.filter((item) => item.courseId !== courseId));
        setOptions((current) => current?.draft ? { ...current, draft: { ...current.draft, status: data.schedule.status, blockingIssues: data.schedule.blockingIssues, entries: current.draft.entries.filter((entry) => String(entry.course?._id || entry.course) !== String(courseId)), pendingCourseIds: (current.draft.pendingCourseIds || []).filter((id) => String(id) !== String(courseId)) } } : current);
        setMessage(data.message);
      } catch (error) { const text = error.response?.data?.message || 'Unable to remove the course from the draft.'; setMessage(text); throw new Error(text); }
      finally { setBusy(false); }
    } });
  };
  const submitMandatoryRemoval = async (event) => {
    event.preventDefault();
    if (!studentId || !removalCourseId || !removalReason.trim()) return;
    setBusy(true); setMessage('');
    try {
      const { data } = await advisorApi.post(`/advising-students/${encodeURIComponent(studentId)}/mandatory-course-removals`, { courseId: removalCourseId, reasonType: removalReasonType, reason: removalReason });
      setMessage(data.message); setRemovalCourseId(''); setRemovalReason('');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to submit the mandatory-course removal request.'); }
    finally { setBusy(false); }
  };

  const selectedCreditHours = [...new Map([
    ...options?.mandatoryCourses || [],
    ...(optionalSelections || []).map((selection) => options?.availableCourses?.find((course) => String(course._id) === selection.courseId)).filter(Boolean)
  ].map((course) => [String(course._id), Number(course.creditHours || 0)])).values()].reduce((total, hours) => total + hours, 0);
  const periodOfferings = [
    ...(options?.mandatoryCourses || []).flatMap((course) => course.offerings || []),
    ...(options?.availableCourses || []).flatMap((course) => course.offerings || [])
  ];
  const selectedEntries = [
    ...Object.values(selections).filter((entry) => entry.offeringId && entry.slotId),
    ...optionalSelections.filter((entry) => entry.courseId && entry.offeringId && entry.slotId)
  ];
  const periodIssues = getPeriodLimitIssues(selectedEntries, periodOfferings);

  return <section className="admin-card">
    <h3>Advising schedule draft</h3>
    <p>Start an open draft even when the student has not submitted preferences. Failed or unattended courses are mandatory and must be assigned to a published group.</p>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="schedule-viewer-controls">
      <label className="admin-field">Find an advising student<input value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Search name or student ID, e.g. Farida or 61-2401" /></label>
      <label className="admin-field">Advising student<select value={studentId} onChange={(event) => setStudentId(event.target.value)}><option value="">Select student</option>{students.filter((student) => `${student.fullName} ${student.studentId}`.toLowerCase().includes(studentSearch.trim().toLowerCase())).map((student) => <option key={student.id} value={student.id}>{student.fullName} · {student.studentId}</option>)}</select></label>
      <label className="admin-field">Academic term<select value={termId} onChange={(event) => setTermId(event.target.value)}><option value="">Select term</option>{terms.map((term) => <option key={term.id} value={term.id}>{term.name} · {term.academicYear}</option>)}</select></label>
      <button type="button" className="admin-secondary" disabled={busy || !studentId || !termId} onClick={load}>Refresh student data</button>
    </div>
    {options && <div className="advisor-draft-summary">
      <div><strong>{options.student.fullName}</strong><span>{options.student.studentId} · Semester {options.student.currentSemester} · {options.allowedCreditHours} allowed credit hours</span><span>Draft status: {options.draft?.status || 'Not created'}</span></div>
      <button type="button" className="admin-primary" onClick={() => setDraftEditorOpen(true)}>Open draft editor</button>
    </div>}
    {options && draftEditorOpen && <div className="advisor-info-modal-overlay" role="presentation" onClick={() => setDraftEditorOpen(false)}><section className="admin-card advisor-info-modal advisor-draft-editor-modal" role="dialog" aria-modal="true" aria-labelledby="advisor-draft-editor-title" onClick={(event) => event.stopPropagation()}>
      <header className="advisor-info-modal-heading"><div><span className="admin-eyebrow">ADVISING WORKFLOW</span><h3 id="advisor-draft-editor-title">Draft for {options.student.fullName}</h3><p>{options.student.studentId} · {terms.find((term) => String(term.id) === String(termId))?.name || 'Selected term'}</p></div><button type="button" className="slot-change-modal-close" aria-label="Close draft editor" onClick={() => setDraftEditorOpen(false)}>×</button></header>
      <p><strong>{options.student.fullName}</strong> · {options.student.studentId} · Semester {options.student.currentSemester} · Allowed credit hours: {options.allowedCreditHours}</p>
      {processed?.schedule && processed.canReopen && <form className="admin-card admin-form" onSubmit={reopenSchedule}>
        <h4>Processed schedule</h4>
        <p>This schedule was processed{processed.schedule.processedBy ? ` by ${processed.schedule.processedBy}` : ''} on {new Date(processed.schedule.processedAt).toLocaleString()} (version {processed.schedule.version}): {processed.schedule.courses.map((course) => course.code).join(', ') || 'no courses'}.</p>
        <p>Reopening returns it to Draft and hides it from the student until it is completed, validated and marked Ready for Student Review again.</p>
        <label className="admin-field">Reason for reopening<textarea value={reopenReason} onChange={(event) => setReopenReason(event.target.value)} maxLength={1000} required placeholder="e.g. The student's transcript was corrected after processing" /></label>
        <button className="admin-danger" disabled={busy || !reopenReason.trim()}>{busy ? 'Reopening…' : 'Reopen schedule'}</button>
      </form>}
      <h4>Student preferences</h4>
      {options.preferences.submitted ? <>
        <p>Last updated: {new Date(options.preferences.lastUpdatedAt).toLocaleString()}</p>
        {options.preferences.items.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Priority</th><th>Type</th><th>Preference</th></tr></thead><tbody>{options.preferences.items.map((item) => <tr key={`${item.kind}-${item.priority}`}><td>{item.priority}</td><td>{KIND_LABELS[item.kind]}</td><td>{describeItem(item)}</td></tr>)}</tbody></table></div> : <p>No ranked preferences were submitted.</p>}
        {options.preferences.note && <p><strong>Student note:</strong> {options.preferences.note}</p>}
      </> : <p>No preferences submitted. You can still create the draft.</p>}
      <h4>Mandatory courses</h4>
      {options.mandatoryCourses.length ? options.mandatoryCourses.map((course) => <fieldset className="admin-slot" key={course._id}><legend><label><input type="checkbox" checked readOnly /> {course.code} · {course.name} · {course.creditHours} credits</label></legend>
        {course.offerings.length ? [...new Set(course.offerings.flatMap((offering) => offering.slots.map((slot) => slot.type)))].map((type) => {
          const key = `${course._id}:${type}`;
          const selected = selections[key];
          const candidates = course.offerings.flatMap((offering) => offering.slots.filter((slot) => slot.type === type).map((slot) => ({ offering, slot })));
          return <label className="admin-field" key={type}>{type} group<select value={selected?.slotId || ''} onChange={(event) => updateSelection(course, type, event.target.value)} required><option value="">Select a published group</option>{candidates.map(({ offering, slot }) => <option key={slot._id} value={slot._id}>{slot.groupNumber} · {slot.day} {slot.startTime}–{slot.endTime} · {slot.room}</option>)}</select></label>;
        }) : <p>No published offering exists for this mandatory course in the selected term.</p>}
      </fieldset>) : <p>No failed or unattended transcript courses are marked mandatory.</p>}
      {canRequestMandatoryRemoval && options.mandatoryCourses.length > 0 && <form className="admin-card admin-form" onSubmit={submitMandatoryRemoval}><h4>Request mandatory-course removal</h4><p>Submit a reason for Coordinator review. The course remains mandatory until the request is approved.</p><div className="admin-form-grid"><label className="admin-field">Mandatory course<select value={removalCourseId} onChange={(event) => setRemovalCourseId(event.target.value)} required><option value="">Select course</option>{options.mandatoryCourses.map((course) => <option key={course._id} value={course._id}>{course.code} · {course.name}</option>)}</select></label><label className="admin-field">Reason type<select value={removalReasonType} onChange={(event) => setRemovalReasonType(event.target.value)}><option value="firstMakeup">First-makeup eligibility</option><option value="secondMakeup">Second-makeup eligibility</option><option value="over157Hours">More than 157 completed hours</option><option value="restrictedPair">Restricted CS, Math, or Physics course pair</option></select></label><label className="admin-field" style={{ gridColumn: '1 / -1' }}>Reason<textarea value={removalReason} onChange={(event) => setRemovalReason(event.target.value)} maxLength={3000} required /></label></div><button className="admin-secondary" disabled={busy}>Submit removal request</button></form>}
      <h4>Other courses in this draft</h4>
      <p>Add a published course and teaching group here to check the semester credit-hour allowance. For the credit-limit example, Hassan has a 30-credit mandatory course; add <strong>TEST 996 · Additional One Credit Course Fixture</strong> to see the draft exceed 30 hours.</p>
      {optionalSelections.map((selection, index) => {
        const course = options.availableCourses?.find((item) => String(item._id) === selection.courseId);
        const offering = course?.offerings.find((item) => String(item._id) === selection.offeringId);
        const mandatoryIds = new Set(options.mandatoryCourses.map((item) => String(item._id)));
        const choices = (options.availableCourses || []).filter((item) => !mandatoryIds.has(String(item._id)));
        return <fieldset className="admin-slot" key={`optional-${index}`}><legend>Additional draft course {index + 1}</legend>
          <div className="admin-form-grid">
            <label className="admin-field">Course<select value={selection.courseId} onChange={(event) => updateOptionalSelection(index, 'courseId', event.target.value)}><option value="">Select a course</option>{choices.map((item) => <option key={item._id} value={item._id}>{item.code} · {item.name} · {item.creditHours} credits</option>)}</select></label>
            <label className="admin-field">Published teaching group<select value={selection.slotId} onChange={(event) => {
              const selectedOffering = course?.offerings.find((item) => item.slots.some((slot) => String(slot._id) === event.target.value));
              const slotId = event.target.value;
              setOptionalSelections((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, offeringId: selectedOffering?._id || '', slotId } : item));
            }} disabled={!course}><option value="">Select a group</option>{course?.offerings.flatMap((item) => item.slots.map((slot) => <option key={`${item._id}-${slot._id}`} value={slot._id}>{slot.type} {slot.groupNumber} · {slot.day} {slot.startTime}–{slot.endTime} · {slot.room}</option>))}</select></label>
          </div>
          <button type="button" className="admin-remove" disabled={busy} onClick={() => removeOptionalCourse(index)}>Remove course</button>
          {offering && <small>Selected offering: {course.code} · {offering.slots.find((slot) => String(slot._id) === selection.slotId)?.day}</small>}
        </fieldset>;
      })}
      <button type="button" className="admin-secondary" onClick={() => setOptionalSelections((current) => [...current, { courseId: '', offeringId: '', slotId: '' }])}>Add course to draft</button>
      <p><strong>Selected course credits:</strong> {selectedCreditHours} of {options.allowedCreditHours} allowed hours. The saved draft response shows any over-limit issue.</p>
      <p className="schedule-period-limit-hint">A day can have up to 6 distinct class periods. Courses at the same time count as one period.</p>
      {periodIssues.length > 0 && <div className="admin-message schedule-period-limit-error" role="alert">{periodIssues.join(' ')}</div>}
      <h4>Bachelor project</h4>
      <p>{options.bachelorProject.eligible ? 'This student meets the current bachelor-project eligibility check.' : `Not eligible: ${!options.bachelorProject.englishComplete ? 'AS 102 and RPW 401 must both be completed; ' : ''}${options.bachelorProject.missingOrFailed.length > 2 ? 'more than two semester 1–6 courses are incomplete or failed.' : 'the eligibility requirements are not met.'}`}</p>
      <label className="admin-field">Project season<select value={projectSeason} onChange={(event) => setProjectSeason(event.target.value)} disabled={!options.bachelorProject.eligible}><option value="">No bachelor project</option><option value="Winter">Winter</option><option value="Spring">Spring</option></select></label>
      {projectSeason && options.bachelorProject.eligible && <>
        <h4>Additional courses with the bachelor project</h4><p>Choose up to 2 core courses and 2 humanities courses. Select these checkboxes after choosing a project season. Any selections remain pending extra-hours approval and payment.</p>
        <div className="admin-course-list">{options.additionalCourses.map((course) => <label className="admin-course-row" key={course._id}><span><input type="checkbox" checked={additionalIds.includes(String(course._id))} disabled={!additionalIds.includes(String(course._id)) && (additionalIds.length >= 4 || (course.category === 'core' && options.additionalCourses.filter((item) => additionalIds.includes(String(item._id)) && item.category === 'core').length >= 2) || (course.category === 'huma' && options.additionalCourses.filter((item) => additionalIds.includes(String(item._id)) && item.category === 'huma').length >= 2))} onChange={() => toggleAdditional(String(course._id))} /> {course.code} · {course.name} · {course.creditHours} credits ({course.category})</span></label>)}</div>
      </>}
      <button type="button" className="admin-primary" disabled={busy || periodIssues.length > 0} onClick={save}>{busy ? 'Saving…' : options.draft ? 'Save open draft' : 'Create open draft'}</button>
      {options.draft && <p>Existing draft status: {options.draft.status}.{options.draft.lastSavedAt && ` Last saved ${new Date(options.draft.lastSavedAt).toLocaleString()}${options.draft.lastSavedBy ? ` by ${options.draft.lastSavedBy}` : ''}.`} You can save an incomplete draft and continue editing it later.</p>}
      {options.draft?.blockingIssues?.length > 0 && <p><strong>Resolve these issues before student review:</strong> {options.draft.blockingIssues.join('; ')}</p>}
      {options.draft?.additionalCoursesApprovalStatus === 'pending' && <p><strong>Student view is blocked:</strong> bachelor-project extra courses are pending approval and payment. Clear those course selections and save to make this schedule eligible for student review.</p>}
      {options.draft && <button type="button" className="admin-secondary" disabled={busy || options.draft.status !== 'draft' || options.draft.additionalCoursesApprovalStatus === 'pending' || options.draft.blockingIssues?.length > 0} onClick={markReadyForStudent}>{options.draft.status === 'draft' ? 'Mark ready for student review' : `Schedule status: ${options.draft.status}`}</button>}
      {canProcessSchedule && options.draft?.status === 'readyForStudentReview' && <>
        {!!options.draft.slotChangeRequests?.some((request) => request.status === 'pending') && <p><strong>Processing is blocked:</strong> resolve all pending student slot-change requests first.</p>}
        {options.draft.additionalCoursesApprovalStatus === 'pending' && <p><strong>Processing is blocked:</strong> resolve extra-course approval and payment choices first.</p>}
        <button type="button" className="admin-primary" disabled={busy || options.draft.blockingIssues?.length > 0} onClick={processSchedule}>{busy ? 'Processing…' : 'Process final schedule'}</button>
      </>}
    </section></div>}
  </section>;
}
