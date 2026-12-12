import React, { useEffect, useMemo, useRef, useState } from 'react';
import { advisorApi } from '../services/api.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import GpaEstimateDrawer from '../components/GpaEstimateDrawer.jsx';
import { useStudentGpa } from '../hooks/useGpa.js';
import { uniqueCourses } from '../utils/gpa.js';

export default function GraduationPlan({ student, onBack }) {
  const { requestConfirmation } = useConfirmation();
  const [data, setData] = useState(null);
  const [assignments, setAssignments] = useState({});
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('status');
  const [busy, setBusy] = useState(false);
  const feedbackRef = useRef(null);
  const [exitReasonType, setExitReasonType] = useState('');
  const [exitReason, setExitReason] = useState('');
  const [exitMessage, setExitMessage] = useState('');
  const [exitBusy, setExitBusy] = useState(false);
  const [predictOpen, setPredictOpen] = useState(false);
  const gpaReport = useStudentGpa(student?.id || '');

  // Loading never clears a message the caller has just set (for example "Graduation plan saved").
  const load = async (keepMessage) => {
    if (!keepMessage) { setMessage(''); setMessageType('status'); }
    try {
      const { data: result } = await advisorApi.get(`/graduation-plans/${encodeURIComponent(student.id)}`);
      setData(result);
      const saved = Object.fromEntries((result.plan?.assignments || []).map((item) => [String(item.courseId), String(item.termId)]));
      setAssignments(saved);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load graduation plan.'); setMessageType('error'); }
  };
  useEffect(() => { load(); }, [student.id]);
  useEffect(() => {
    if (message) feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [message]);

  const coursesByTerm = useMemo(() => (data?.terms || []).map((term) => ({ ...term, courses: (data?.remaining || []).filter((course) => assignments[String(course._id)] === String(term._id)) })), [data, assignments]);
  const creditsFor = (termId) => (data?.remaining || []).filter((course) => assignments[String(course._id)] === String(termId)).reduce((sum, course) => sum + Number(course.creditHours || 0), 0);
  const unassigned = (data?.remaining || []).filter((course) => !assignments[String(course._id)]);
  const overLimitTerms = coursesByTerm.filter((term) => creditsFor(term._id) > (data?.allowedCreditHours || 0));
  const seasonsWithoutTerm = (course) => (course.offeringSeasons || []).filter((season) => !(data?.terms || []).some((term) => term.season === season));
  const catalogueProblems = (data?.remaining || []).filter((course) => course.unavailableInCatalogue);

  const save = async (event) => {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      const payload = (data.remaining || []).filter((course) => assignments[String(course._id)]).map((course) => ({ courseId: course._id, termId: assignments[String(course._id)] }));
      const { data: result } = await advisorApi.put(`/graduation-plans/${encodeURIComponent(student.id)}`, { assignments: payload });
      setMessage(result.message);
      setMessageType('status');
      await load(true);
    } catch (error) {
      const response = error.response?.data;
      setMessage(response?.missingCourseCodes?.length ? `${response.message}: ${response.missingCourseCodes.join(', ')}` : response?.courses?.length ? `${response.message}: ${response.courses.join(', ')}` : response?.message || 'Unable to save graduation plan.');
      setMessageType('error');
    } finally { setBusy(false); }
  };

  const submitPlan = async () => {
    setBusy(true); setMessage('');
    try {
      const payload = (data.remaining || []).filter((course) => assignments[String(course._id)]).map((course) => ({ courseId: course._id, termId: assignments[String(course._id)] }));
      await advisorApi.put(`/graduation-plans/${encodeURIComponent(student.id)}`, { assignments: payload });
      const { data: result } = await advisorApi.post(`/graduation-plans/${encodeURIComponent(student.id)}/submit`);
      setMessage(result.message);
      setMessageType('status');
      await load(true);
    } catch (error) {
      const response = error.response?.data;
      setMessage(response?.missingCourseCodes?.length ? `${response.message}: ${response.missingCourseCodes.join(', ')}` : response?.courses?.length ? `${response.message}: ${response.courses.join(', ')}` : response?.message || 'Unable to submit graduation plan.');
      setMessageType('error');
    } finally { setBusy(false); }
  };

  const deleteDraft = () => {
    requestConfirmation({ action: 'delete', itemName: `${student.fullName || student.studentId}'s graduation-plan draft`, successMessage: 'Graduation-plan draft deleted.', onConfirm: async () => {
      setBusy(true); setMessage('');
      try {
        const { data: result } = await advisorApi.delete(`/graduation-plans/${encodeURIComponent(student.id)}`);
        setMessage(result.message); setMessageType('status'); await load(true);
      } catch (error) { const text = error.response?.data?.message || 'Unable to delete graduation-plan draft.'; setMessage(text); setMessageType('error'); throw new Error(text); }
      finally { setBusy(false); }
    } });
  };

  const submitExitExam = async (event) => {
    event.preventDefault();
    const failed = data?.failedCourses || [];
    if (failed.length !== 1 || !exitReasonType || !exitReason.trim()) return;
    setExitBusy(true); setExitMessage('');
    try {
      const { data: result } = await advisorApi.post(`/advising-students/${encodeURIComponent(student.id)}/exit-exam-requests`, {
        courseCode: failed[0].code, reasonType: exitReasonType, reason: exitReason
      });
      setExitMessage(result.message || 'Exit-exam request submitted.');
      setExitReason('');
    } catch (error) { setExitMessage(error.response?.data?.message || 'Unable to submit the exit-exam request.'); }
    finally { setExitBusy(false); }
  };

  return <section className="admin-workspace graduation-plan">
    <div className="admin-heading"><div><span className="admin-eyebrow">ADVISING · REQUIREMENT 103</span><h2>Graduation plan</h2><p>{student.fullName} · {student.studentId || student.email}</p></div><button className="admin-secondary" type="button" onClick={onBack}>Back to student</button></div>
    {!data ? <div className="admin-card">{message || 'Loading graduation plan…'}</div> : <>
      {data.plan && <div className="admin-card"><strong>Status: {data.plan.status === 'submitted' ? 'Submitted · awaiting Coordinator decision' : 'Private draft'}</strong>{data.plan.submittedAt && <span> · Submitted {new Date(data.plan.submittedAt).toLocaleString()}</span>}{data.plan.status === 'draft' && data.plan.decisionNote && <div className="graduation-decision-note"><strong>Coordinator response · returned for correction</strong><p>{data.plan.decisionNote}</p></div>}</div>}
      <div className="admin-card"><strong>Term allowance: {data.allowedCreditHours} credit hours</strong><span> Standard allowance: {data.standardCreditHours}</span>
        <p>Courses before semester {data.student.currentSemester} are treated as completed. The plan covers semester {data.student.currentSemester} onward plus any failed or unattended courses.</p>
        {data.approvedExitExam && <p>Approved exit exam covers failed course {data.approvedExitExam.courseCode}; that course is excluded from remaining assignments.</p>}
        {!data.terms.length && <p>No upcoming academic terms exist yet. An administrator must create the next Winter, Spring and Summer terms before a plan can be saved.</p>}
        {catalogueProblems.length > 0 && <p>These curriculum courses are missing from the course catalogue and must be added first: {catalogueProblems.map((course) => course.code).join(', ')}.</p>}
        {overLimitTerms.length > 0 && <p>Over the credit-hour limit: {overLimitTerms.map((term) => `${term.name} (${creditsFor(term._id)}/${data.allowedCreditHours})`).join(', ')}.</p>}
        {data.remaining.length > 0 && <p>{data.remaining.length - unassigned.length} of {data.remaining.length} remaining courses assigned.{unassigned.length > 0 && ` Still unassigned: ${unassigned.map((course) => course.code).join(', ')}.`}</p>}
      </div>
      <div className="admin-card">
        <h3>Request an exit exam</h3>
        {(data.failedCourses || []).length !== 1 ? <p>An exit-exam request is available only when exactly one failed course remains. This student has {(data.failedCourses || []).length}.</p> : <>
          {(() => {
            const course = data.failedCourses[0];
            const evidence = course.exitExamReasons || {};
            if (course.unavailableInCatalogue) return <p>{course.code} is the single remaining failed course, but it is missing from the course catalogue. Add the catalogue record before requesting an exit exam.</p>;
            return <>
              <p><strong>{course.code} · {course.name}</strong> is the student’s single remaining failed course.</p>
              <p>Upcoming terms checked: {(data.terms || []).map((term) => `${term.name} (${term.season})`).join(', ') || 'none recorded'}.</p>
              {evidence.validTerms?.length > 0 && <p>Current valid placement options: {evidence.validTerms.map((term) => `${term.name} (${term.season})`).join(', ')}.</p>}
              {!evidence.courseNotOffered && !evidence.noValidPlacement ? <div className="admin-message" role="status">This course currently has a valid placement in an upcoming term, so an exit-exam request cannot be submitted. Update the graduation plan or term data if those options are no longer valid.</div> : <form onSubmit={submitExitExam} className="admin-form">
                <label className="admin-field">Reason the course cannot be placed
                  <select required value={exitReasonType} onChange={(event) => setExitReasonType(event.target.value)}>
                    <option value="">Choose a reason</option>
                    {evidence.courseNotOffered && <option value="courseNotOffered">The course is not offered in any upcoming Winter, Spring, or Summer term</option>}
                    {evidence.noValidPlacement && <option value="noValidPlacement">No valid placement remains under the term, prerequisite, and credit-hour rules</option>}
                  </select>
                </label>
                <label className="admin-field">Explanation
                  <textarea required maxLength={3000} rows={4} value={exitReason} onChange={(event) => setExitReason(event.target.value)} placeholder="Explain why this failed course cannot be repeated before graduation." />
                </label>
                {exitMessage && <div className="admin-message" role="status">{exitMessage}</div>}
                <button className="admin-primary" disabled={exitBusy}>{exitBusy ? 'Submitting…' : 'Submit exit-exam request'}</button>
              </form>}
            </>;
          })()}
        </>}
      </div>
      <form onSubmit={save}>
        <div className="admin-card"><h3>Remaining courses ({data.remaining.length})</h3>
          {data.remaining.map((course) => {
            const seasons = new Set(course.offeringSeasons || []);
            const options = data.terms.filter((term) => seasons.has(term.season));
            const missingSeasons = seasonsWithoutTerm(course);
            return <label className="admin-field graduation-course" key={course._id || course.code}>
              <span><strong>{course.code} · {course.name}</strong><small>{course.creditHours} credits · offered {(course.offeringSeasons || []).join(', ') || 'No seasons recorded'}{course.prerequisiteCodes.length ? ` · Prerequisites: ${course.prerequisiteCodes.join(', ')}` : ''}{course.failed ? ' · failed retake' : ''}{!options.length && course.offeringSeasons?.length ? ` · no upcoming ${missingSeasons.join('/')} term exists` : ''}</small></span>
              <select disabled={!course._id || data.plan?.status === 'submitted'} value={assignments[String(course._id)] || ''} onChange={(event) => setAssignments((current) => ({ ...current, [String(course._id)]: event.target.value }))}>
                <option value="">Choose term</option>{options.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.season}</option>)}
              </select>
            </label>;
          })}
          {!data.remaining.length && <p>All required courses are completed or covered by an approved exit exam.</p>}
        </div>
        <div className="graduation-terms">{coursesByTerm.map((term) => <article className="admin-card" key={term._id}><h3>{term.name} · {term.season}</h3>{term._id === coursesByTerm[0]?._id && gpaReport.data && term.courses.length > 0 && <button type="button" className="admin-primary" onClick={() => setPredictOpen(true)}>Predict GPA</button>}<p>{creditsFor(term._id)} / {data.allowedCreditHours} credit hours</p>{term.courses.map((course) => <div key={course._id}>{course.code} · {course.name} ({course.creditHours} credits)</div>)}{!term.courses.length && <small>No courses assigned</small>}</article>)}</div>
        <div className="graduation-plan-action-bar">
          <div className="graduation-plan-destructive-actions">
            {data.plan && <button className="admin-danger" disabled={busy} type="button" onClick={deleteDraft}>Delete draft</button>}
          </div>
          <div className="graduation-plan-submit-actions">
          {data.plan?.status !== 'submitted' && <>
            <button className="admin-primary" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save draft'}</button>
            <button className="admin-primary" disabled={busy} type="button" onClick={submitPlan}>{busy ? 'Submitting…' : 'Submit finalized plan'}</button>
          </>}
          </div>
        </div>
        {message && <div ref={feedbackRef} className={`admin-message graduation-feedback ${messageType === 'error' ? 'is-error' : 'is-status'}`} role={messageType === 'error' ? 'alert' : 'status'}>{message}</div>}
      </form>
    </>}
    {predictOpen && coursesByTerm[0] && <GpaEstimateDrawer open={predictOpen} onClose={() => setPredictOpen(false)} eyebrow={`PREDICTION · ${String(coursesByTerm[0].name || '').toUpperCase()}`} title="Predict next term" intro={`${student.fullName}'s planned courses for the next term. Assume a grade for each one. Nothing is saved.`} courses={uniqueCourses(coursesByTerm[0].courses)} gpa={gpaReport.data} />}
  </section>;
}