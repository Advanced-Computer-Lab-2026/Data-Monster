import React, { useCallback, useEffect, useState } from 'react';
import { advisorApi, preferencesApi, schedulesApi } from '../services/api.js';
import { KIND_LABELS, describeItem } from './SchedulingPreferences.jsx';
import { getPeriodLimitIssues } from '../utils/schedulePeriods.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';
import ShowMoreList from '../components/ShowMoreList.jsx';

export default function AdvisingDraftPanel({ studentId = '', termId = '', studentSummary = null, onScheduleUpdated, onEditorOpenChange = () => {}, canProcessSchedule = false, canRequestMandatoryRemoval = false }) {
  const { requestConfirmation, notify } = useConfirmation();
  const [terms, setTerms] = useState([]);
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
  const [validationIssuesOpen, setValidationIssuesOpen] = useState(false);
  const [validationIssues, setValidationIssues] = useState([]);
  const [validationDialogIntro, setValidationDialogIntro] = useState('The draft was saved, but these issues must be resolved before it can be sent for student review.');
  const validationDialogRef = useDialogFocus(validationIssuesOpen, () => setValidationIssuesOpen(false));

  useEffect(() => {
    if (!draftEditorOpen) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') { setDraftEditorOpen(false); onEditorOpenChange(false); } };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [draftEditorOpen, onEditorOpenChange]);

  useEffect(() => {
    preferencesApi.get('/terms')
      .then(({ data: termData }) => {
        setTerms(termData.terms || []);
      })
      .catch((error) => setMessage(error.response?.data?.message || 'Unable to load academic terms.'));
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
  const refreshAfterValidationFailure = async (error, fallbackMessage) => {
    const response = error.response?.data || {};
    const blockingIssues = Array.isArray(response.blockingIssues) ? response.blockingIssues : [];
    await load();
    if (blockingIssues.length) {
      setOptions((current) => current ? {
        ...current,
        draft: current.draft ? { ...current.draft, blockingIssues } : current.draft
      } : current);
      setValidationIssues(blockingIssues);
      setValidationDialogIntro('These issues must be resolved before the schedule can proceed.');
      setValidationIssuesOpen(true);
    }
    setMessage(response.message || fallbackMessage);
  };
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
      if (periodIssues.length) {
        setMessage('');
        setValidationIssues(periodIssues);
        setValidationDialogIntro('The draft was not saved because these schedule rules are not satisfied.');
        setValidationIssuesOpen(true);
        return;
      }
      const scheduledIds = new Set(entries.map((entry) => String(entry.courseId)));
      const pendingCourseIds = [...new Set(optionalSelections.filter((entry) => entry.courseId && !entry.slotId && !scheduledIds.has(String(entry.courseId))).map((entry) => entry.courseId))];
      const { data } = await schedulesApi.put(`/advising/${encodeURIComponent(studentId)}/draft`, { termId, entries, mandatoryCourseIds: options.mandatoryCourses.map((course) => course._id), bachelorProjectSeason: projectSeason || undefined, additionalCourseIds: additionalIds, pendingCourseIds });
      const blockers = data.schedule.blockingIssues || [];
      await load();
      setMessage(`${data.message}. Status: ${data.schedule.status}.${data.schedule.isComplete === false ? ' The draft is incomplete; you can continue editing it later.' : ''}${data.schedule.additionalCoursesApprovalStatus === 'pending' ? ' Additional courses need extra-hours approval and payment before the schedule can proceed.' : ''}`);
      if (blockers.length) {
        setValidationIssues(blockers);
        setValidationDialogIntro('The draft was saved, but these issues must be resolved before it can be sent for student review.');
        setValidationIssuesOpen(true);
      }
    } catch (error) {
      setMessage('');
      setValidationIssues([error.response?.data?.message || 'Unable to save the advising draft.']);
      setValidationDialogIntro('The draft could not be saved.');
      setValidationIssuesOpen(true);
    }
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
    } catch (error) { await refreshAfterValidationFailure(error, 'Unable to mark this schedule ready for student review.'); }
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
    } catch (error) { await refreshAfterValidationFailure(error, 'Unable to process this advising schedule.'); }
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
      const { data } = await advisorApi.post(`/advising-students/${encodeURIComponent(studentId)}/mandatory-course-removals`, { courseId: removalCourseId, reasonType: removalReasonType, reason: removalReason }, { skipGlobalSuccessToast: true });
      setMessage(''); notify(data.message || 'Mandatory-course removal request submitted successfully.'); setRemovalCourseId(''); setRemovalReason('');
    } catch (error) { setMessage(''); notify(error.response?.data?.message || 'Unable to submit the mandatory-course removal request.', 'error'); }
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
  const additionalCourseGroups = [
    { category: 'core', title: 'Core courses', limit: 2 },
    { category: 'huma', title: 'Humanities', limit: 2 }
  ].map((group) => ({
    ...group,
    courses: options?.additionalCourses?.filter((course) => course.category === group.category) || [],
    selectedCount: options?.additionalCourses?.filter((course) => course.category === group.category && additionalIds.includes(String(course._id))).length || 0
  }));

  return <section className={`admin-card advising-draft-panel${draftEditorOpen ? ' advisor-draft-editor-mode' : ''}`}>
    {!draftEditorOpen && <h3>Advising schedule draft</h3>}
    {message && <div className="admin-message" role="status">{message}</div>}
    {!studentId && !draftEditorOpen && <p>Select an advising student above to review or create a draft.</p>}
    {options && !draftEditorOpen && <>
      <section className="req59-summary" aria-labelledby="req59-summary-heading">
        <div className="req59-summary-heading"><div><h4 id="req59-summary-heading">Advising student overview</h4></div><span className="req59-readonly-label">Read-only summary</span></div>
        <dl className="req59-summary-grid">
          <div><dt>Advising reason</dt><dd>{studentSummary?.advisingReason || 'Not recorded'}</dd></div>
          <div><dt>Credit-hour allowance</dt><dd>{options.allowedCreditHours != null ? `${options.allowedCreditHours} credit hours` : 'Not available'}</dd></div>
          <div><dt>Schedule status</dt><dd>{options.draft?.status || studentSummary?.scheduleStatus || 'No draft created'}</dd></div>
          <div><dt>Bachelor-project eligibility</dt><dd><span className={`req59-status ${options.bachelorProject?.eligible ? 'is-positive' : 'is-negative'}`}><span aria-hidden="true">{options.bachelorProject?.eligible ? '✓' : '!'}</span>{options.bachelorProject?.eligible ? 'Eligible' : 'Not eligible'}</span></dd></div>
        </dl>
      </section>
      <div className="advisor-draft-summary">
      <div><strong>{options.student.fullName}</strong><span>{options.student.studentId} · Semester {options.student.currentSemester} · {options.allowedCreditHours} allowed credit hours</span><span>Draft status: {options.draft?.status || 'Not created'}</span></div>
      <button type="button" className="admin-primary" onClick={() => { setDraftEditorOpen(true); onEditorOpenChange(true); }}>Open draft editor</button>
      </div>
    </>}
    {options && draftEditorOpen && <div className="advisor-draft-editor-content">
      <header className="advisor-draft-page-heading"><div><span className="admin-eyebrow">ADVISING WORKFLOW</span><h3>Draft editor</h3><p>{options.student.fullName} · {options.student.studentId} · Semester {options.student.currentSemester} · {terms.find((term) => String(term.id) === String(termId))?.name || 'Selected term'}</p></div><button type="button" className="admin-secondary" onClick={() => { setDraftEditorOpen(false); onEditorOpenChange(false); }}>Back to Draft &amp; Review</button></header>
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
      {options.mandatoryCourses.length ? options.mandatoryCourses.map((course) => <fieldset className="admin-slot" key={course._id}><legend><label><input type="checkbox" checked readOnly /> {course.code} · {course.name} · {course.creditHours} credits <small className="mandatory-course-reason">{course.mandatoryStatus === 'unattended' ? 'Unattended' : `Failed · ${course.mandatoryGrade || 'grade not recorded'}`}{course.mandatorySemester ? ` · Semester ${course.mandatorySemester}` : ''}</small></label></legend>
        {course.offerings.length ? [...new Set(course.offerings.flatMap((offering) => offering.slots.map((slot) => slot.type)))].map((type) => {
          const key = `${course._id}:${type}`;
          const selected = selections[key];
          const candidates = course.offerings.flatMap((offering) => offering.slots.filter((slot) => slot.type === type).map((slot) => ({ offering, slot })));
          return <label className="admin-field" key={type}>{type} group<select value={selected?.slotId || ''} onChange={(event) => updateSelection(course, type, event.target.value)} required><option value="">Select a published group</option>{candidates.map(({ slot }) => <option key={slot._id} value={slot._id}>{slot.groupNumber} · {slot.day} {slot.startTime}–{slot.endTime} · {slot.room} · {slot.remainingCapacity ?? 0} seats remaining</option>)}</select></label>;
        }) : <p>No published offering exists for this mandatory course in the selected term.</p>}
      </fieldset>) : <p>No failed or unattended transcript courses are marked mandatory.</p>}
      {canRequestMandatoryRemoval && options.mandatoryCourses.length > 0 && <form className="admin-card admin-form mandatory-removal-form" onSubmit={submitMandatoryRemoval}><h4>Request mandatory-course removal</h4><p>Submit a reason for Coordinator review. The course remains mandatory until the request is approved.</p><div className="admin-form-grid"><label className="admin-field">Mandatory course<select value={removalCourseId} onChange={(event) => setRemovalCourseId(event.target.value)} required><option value="">Select course</option>{options.mandatoryCourses.map((course) => <option key={course._id} value={course._id}>{course.code} · {course.name}</option>)}</select></label><label className="admin-field">Reason type<select value={removalReasonType} onChange={(event) => setRemovalReasonType(event.target.value)}><option value="firstMakeup">First-makeup eligibility</option><option value="secondMakeup">Second-makeup eligibility</option><option value="over157Hours">More than 157 completed hours</option><option value="restrictedPair">Restricted CS, Math, or Physics course pair</option></select></label><label className="admin-field" style={{ gridColumn: '1 / -1' }}>Reason<textarea value={removalReason} onChange={(event) => setRemovalReason(event.target.value)} maxLength={3000} required /></label></div><div className="mandatory-removal-actions"><button className="admin-secondary" disabled={busy}>Submit removal request</button></div></form>}
      {!projectSeason && <>
      <h4>Other courses in this draft</h4>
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
            }} disabled={!course}><option value="">Select a group</option>{course?.offerings.flatMap((item) => item.slots.map((slot) => <option key={`${item._id}-${slot._id}`} value={slot._id}>{slot.type} {slot.groupNumber} · {slot.day} {slot.startTime}–{slot.endTime} · {slot.room} · {slot.remainingCapacity ?? 0} seats remaining</option>))}</select></label>
          </div>
          <button type="button" className="admin-remove" disabled={busy} onClick={() => removeOptionalCourse(index)}>Remove course</button>
          {offering && <small>Selected offering: {course.code} · {offering.slots.find((slot) => String(slot._id) === selection.slotId)?.day}</small>}
        </fieldset>;
      })}
      <button type="button" className="admin-secondary" onClick={() => setOptionalSelections((current) => [...current, { courseId: '', offeringId: '', slotId: '' }])}>Add course to draft</button>
      </>}
      <section className="draft-credit-summary" aria-live="polite" aria-label="Draft credit-hour summary">
        <div className="draft-credit-metric is-selected"><span>Selected</span><strong>{selectedCreditHours}</strong><small>credit hours</small></div>
        <div className="draft-credit-metric"><span>Allowed</span><strong>{options.allowedCreditHours}</strong><small>credit hours</small></div>
        <div className={`draft-credit-metric${selectedCreditHours > options.allowedCreditHours ? ' is-over-limit' : ''}`}><span>Extra</span><strong>{Math.max(0, selectedCreditHours - options.allowedCreditHours)}</strong><small>over allowance</small></div>
        <div className={`draft-credit-metric${selectedCreditHours <= options.allowedCreditHours ? ' is-remaining' : ''}`}><span>Remaining</span><strong>{Math.max(0, options.allowedCreditHours - selectedCreditHours)}</strong><small>credit hours</small></div>
      </section>
      <p className="draft-credit-helper">Selected credits update as courses are added or removed. Any extra hours must satisfy the applicable approval rules.</p>
      <p className="schedule-period-limit-hint">A day can have up to 6 distinct class periods. Courses at the same time count as one period.</p>
      {periodIssues.length > 0 && <div className="admin-message schedule-period-limit-error" role="alert">{periodIssues.join(' ')}</div>}
      <h4>Bachelor project</h4>
      <p>{options.bachelorProject.eligible ? 'This student meets the current bachelor-project eligibility check.' : `Not eligible: ${!options.bachelorProject.englishComplete ? 'AS 102 and RPW 401 must both be completed; ' : ''}${options.bachelorProject.missingOrFailed.length > 2 ? 'more than two semester 1–6 courses are incomplete or failed.' : 'the eligibility requirements are not met.'}`}</p>
      <label className="admin-field">Project season<select value={projectSeason} onChange={(event) => { const nextSeason = event.target.value; setProjectSeason(nextSeason); if (nextSeason) setOptionalSelections([]); }} disabled={!options.bachelorProject.eligible || !['Winter', 'Spring'].includes(options.term.season)}><option value="">No bachelor project</option><option value="Winter" disabled={options.term.season !== 'Winter'}>Winter</option><option value="Spring" disabled={options.term.season !== 'Spring'}>Spring</option></select>{!['Winter', 'Spring'].includes(options.term.season) && <small>Select a Winter or Spring academic term to add the bachelor project.</small>}</label>
      {projectSeason && options.bachelorProject.eligible && <section className="bachelor-draft-additional-courses">
        <header className="bachelor-draft-additional-heading"><div><span className="admin-eyebrow">PROJECT ADD-ONS</span><h4>Additional courses with the bachelor project</h4><p>Choose up to two Core courses and two Humanities courses. Selected courses require extra-hours approval and payment.</p></div><span className="bachelor-draft-course-count">{additionalIds.length}<span> of 4 selected</span></span></header>
        <div className="bachelor-draft-course-groups">{additionalCourseGroups.map((group) => <section className="bachelor-draft-course-group" key={group.category}>
          <header><div><h5>{group.title}</h5><span>Choose up to {group.limit}</span></div><strong>{group.selectedCount} / {group.limit}</strong></header>
          <div className="bachelor-draft-course-options">{group.courses.length ? <ShowMoreList items={group.courses} label="courses" className="bachelor-draft-course-options-list" renderItem={(course) => <label className={`bachelor-draft-course-option${additionalIds.includes(String(course._id)) ? ' selected' : ''}`} key={course._id}>
            <input type="checkbox" checked={additionalIds.includes(String(course._id))} disabled={!additionalIds.includes(String(course._id)) && (additionalIds.length >= 4 || group.selectedCount >= group.limit)} onChange={() => toggleAdditional(String(course._id))} />
            <span className="bachelor-draft-course-info"><strong>{course.code} · {course.name}</strong><small>{course.creditHours} credits</small></span>
          </label>} /> : <p className="bachelor-draft-course-empty">No {group.title.toLowerCase()} courses are available.</p>}</div>
        </section>)}</div>
      </section>}
      <button type="button" className="admin-primary" disabled={busy || periodIssues.length > 0} onClick={save}>{busy ? 'Saving…' : options.draft ? 'Save open draft' : 'Create open draft'}</button>
      {options.draft && <p>Existing draft status: {options.draft.status}.{options.draft.lastSavedAt && ` Last saved ${new Date(options.draft.lastSavedAt).toLocaleString()}${options.draft.lastSavedBy ? ` by ${options.draft.lastSavedBy}` : ''}.`} You can save an incomplete draft and continue editing it later.</p>}
      {options.draft?.blockingIssues?.length > 0 && <button type="button" className="admin-warning-button" onClick={() => { setValidationIssues(options.draft.blockingIssues); setValidationDialogIntro('The draft was saved, but these issues must be resolved before it can be sent for student review.'); setValidationIssuesOpen(true); }}><span aria-hidden="true">!</span> View validation issues ({options.draft.blockingIssues.length})</button>}
      {options.draft?.additionalCoursesApprovalStatus === 'pending' && <p><strong>Student view is blocked:</strong> bachelor-project extra courses are pending approval and payment. Clear those course selections and save to make this schedule eligible for student review.</p>}
      {options.draft && <button type="button" className="admin-secondary" disabled={busy || options.draft.status !== 'draft' || options.draft.additionalCoursesApprovalStatus === 'pending' || options.draft.blockingIssues?.length > 0} onClick={markReadyForStudent}>{options.draft.status === 'draft' ? 'Mark ready for student review' : `Schedule status: ${options.draft.status}`}</button>}
      {canProcessSchedule && options.draft?.status === 'readyForStudentReview' && <>
        {!!options.draft.slotChangeRequests?.some((request) => request.status === 'pending') && <p><strong>Processing is blocked:</strong> resolve all pending student slot-change requests first.</p>}
        {options.draft.additionalCoursesApprovalStatus === 'pending' && <p><strong>Processing is blocked:</strong> resolve extra-course approval and payment choices first.</p>}
        <button type="button" className="admin-primary" disabled={busy || options.draft.blockingIssues?.length > 0} onClick={processSchedule}>{busy ? 'Processing…' : 'Process final schedule'}</button>
      </>}
    </div>}
    {validationIssuesOpen && <div className="validation-issues-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setValidationIssuesOpen(false); }}>
      <section ref={validationDialogRef} tabIndex={-1} className="validation-issues-dialog" role="dialog" aria-modal="true" aria-labelledby="validation-issues-title">
        <header><div><span className="admin-eyebrow">DRAFT VALIDATION</span><h3 id="validation-issues-title">Resolve these issues before student review</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close validation issues" onClick={() => setValidationIssuesOpen(false)}>×</button></header>
        <p>{validationDialogIntro}</p>
        <ul>{(validationIssues.length ? validationIssues : options?.draft?.blockingIssues || []).map((issue, index) => <li key={`${issue}-${index}`}>{issue}</li>)}</ul>
        <button type="button" className="admin-primary" onClick={() => setValidationIssuesOpen(false)}>Close</button>
      </section>
    </div>}
  </section>;
}
