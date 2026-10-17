import React, { useEffect, useMemo, useState } from 'react';
import { advisorApi } from '../services/api.js';

export default function GraduationPlan({ student, onBack }) {
  const [data, setData] = useState(null);
  const [assignments, setAssignments] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // Loading never clears a message the caller has just set (for example "Graduation plan saved").
  const load = async (keepMessage) => {
    if (!keepMessage) setMessage('');
    try {
      const { data: result } = await advisorApi.get(`/graduation-plans/${encodeURIComponent(student.id)}`);
      setData(result);
      const saved = Object.fromEntries((result.plan?.assignments || []).map((item) => [String(item.courseId), String(item.termId)]));
      setAssignments(saved);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load graduation plan.'); }
  };
  useEffect(() => { load(); }, [student.id]);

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
      const payload = (data.remaining || []).map((course) => ({ courseId: course._id, termId: assignments[String(course._id)] }));
      const { data: result } = await advisorApi.put(`/graduation-plans/${encodeURIComponent(student.id)}`, { assignments: payload });
      setMessage(result.message);
      await load(true);
    } catch (error) {
      const response = error.response?.data;
      setMessage(response?.missingCourseCodes?.length ? `${response.message}: ${response.missingCourseCodes.join(', ')}` : response?.courses?.length ? `${response.message}: ${response.courses.join(', ')}` : response?.message || 'Unable to save graduation plan.');
    } finally { setBusy(false); }
  };

  return <section className="admin-workspace graduation-plan">
    <div className="admin-heading"><div><span className="admin-eyebrow">ADVISING · REQUIREMENT 103</span><h2>Graduation plan</h2><p>{student.fullName} · {student.studentId || student.email}</p></div><button className="admin-secondary" type="button" onClick={onBack}>Back to student</button></div>
    {message && <div className="admin-message" role="alert">{message}</div>}
    {!data ? <div className="admin-card">Loading graduation plan…</div> : <>
      <div className="admin-card"><strong>Term allowance: {data.allowedCreditHours} credit hours</strong><span> Standard allowance: {data.standardCreditHours}</span>
        <p>Courses before semester {data.student.currentSemester} are treated as completed. The plan covers semester {data.student.currentSemester} onward plus any failed or unattended courses.</p>
        {data.approvedExitExam && <p>Approved exit exam covers failed course {data.approvedExitExam.courseCode}; that course is excluded from remaining assignments.</p>}
        {!data.terms.length && <p>No upcoming academic terms exist yet. An administrator must create the next Winter, Spring and Summer terms before a plan can be saved.</p>}
        {catalogueProblems.length > 0 && <p>These curriculum courses are missing from the course catalogue and must be added first: {catalogueProblems.map((course) => course.code).join(', ')}.</p>}
        {overLimitTerms.length > 0 && <p>Over the credit-hour limit: {overLimitTerms.map((term) => `${term.name} (${creditsFor(term._id)}/${data.allowedCreditHours})`).join(', ')}.</p>}
        {data.remaining.length > 0 && <p>{data.remaining.length - unassigned.length} of {data.remaining.length} remaining courses assigned.{unassigned.length > 0 && ` Still unassigned: ${unassigned.map((course) => course.code).join(', ')}.`}</p>}
      </div>
      <form onSubmit={save}>
        <div className="admin-card"><h3>Remaining courses ({data.remaining.length})</h3>
          {data.remaining.map((course) => {
            const seasons = new Set(course.offeringSeasons || []);
            const options = data.terms.filter((term) => seasons.has(term.season));
            const missingSeasons = seasonsWithoutTerm(course);
            return <label className="admin-field graduation-course" key={course._id || course.code}>
              <span><strong>{course.code} · {course.name}</strong><small>{course.creditHours} credits · offered {(course.offeringSeasons || []).join(', ') || 'No seasons recorded'}{course.prerequisiteCodes.length ? ` · Prerequisites: ${course.prerequisiteCodes.join(', ')}` : ''}{course.failed ? ' · failed retake' : ''}{!options.length && course.offeringSeasons?.length ? ` · no upcoming ${missingSeasons.join('/')} term exists` : ''}</small></span>
              <select required disabled={!course._id} value={assignments[String(course._id)] || ''} onChange={(event) => setAssignments((current) => ({ ...current, [String(course._id)]: event.target.value }))}>
                <option value="">Choose term</option>{options.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.season}</option>)}
              </select>
            </label>;
          })}
          {!data.remaining.length && <p>All required courses are completed or covered by an approved exit exam.</p>}
        </div>
        <div className="graduation-terms">{coursesByTerm.map((term) => <article className="admin-card" key={term._id}><h3>{term.name} · {term.season}</h3><p>{creditsFor(term._id)} / {data.allowedCreditHours} credit hours</p>{term.courses.map((course) => <div key={course._id}>{course.code} · {course.name} ({course.creditHours} credits)</div>)}{!term.courses.length && <small>No courses assigned</small>}</article>)}</div>
        <button className="admin-primary" disabled={busy || !data.remaining.length}>{busy ? 'Saving…' : data.plan ? 'Save changes' : 'Save graduation plan'}</button>
      </form>
    </>}
  </section>;
}