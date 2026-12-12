import React, { useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';
import GpaEstimateDrawer from '../components/GpaEstimateDrawer.jsx';
import { useStudentGpa } from '../hooks/useGpa.js';
import { nextPlannedTerm, uniqueCourses } from '../utils/gpa.js';

const dateLabel = (value) => value ? new Date(value).toLocaleDateString() : '—';

export default function StudentGraduationPlan() {
  const [plan, setPlan] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [predictOpen, setPredictOpen] = useState(false);
  const gpaReport = useStudentGpa('me');

  useEffect(() => {
    let active = true;
    studentsApi.get('/me/graduation-plan')
      .then(({ data }) => { if (active) { setPlan(data.plan || null); setMessage(data.message || ''); } })
      .catch((error) => { if (active) setMessage(error.response?.data?.message || 'Unable to load your graduation plan.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const nextTerm = plan ? nextPlannedTerm(plan.terms || [], (group) => group.term.termStart) : null;
  const nextCourses = uniqueCourses(nextTerm?.courses || []);

  return <section className="admin-workspace student-graduation-page">
    <div className="student-graduation-heading"><span className="admin-eyebrow">ACADEMIC PROGRESS</span><h2>Graduation plan</h2><p>Your approved course plan and upcoming terms.</p></div>
    {loading ? <div className="student-plan-empty">Loading your graduation plan…</div> : !plan ? <div className="student-plan-empty"><div className="student-plan-empty-icon" aria-hidden="true">✓</div><h3>Your plan isn’t available yet</h3><p>{message || 'Your submitted graduation plan will appear here after the Coordinator accepts it.'}</p></div> : <>
      <div className="student-plan-banner"><span className="student-plan-check" aria-hidden="true">✓</span><div><strong>Plan accepted</strong><p>Your Coordinator accepted this graduation plan on {dateLabel(plan.decidedAt)}.</p></div><span className="student-plan-status">Accepted</span></div>
      <div className="student-plan-overview"><div><small>Submitted by</small><strong>{plan.advisor?.name || 'Your Advisor'}</strong></div><div><small>Submitted</small><strong>{dateLabel(plan.submittedAt)}</strong></div><div><small>Planned courses</small><strong>{plan.courseCount}</strong></div><div><small>Terms</small><strong>{plan.terms.length}</strong></div></div>
      {plan.decisionNote && <div className="student-plan-note"><strong>Coordinator note</strong><p>{plan.decisionNote}</p></div>}
      <div className="student-plan-term-list">{plan.terms.map((group) => <section key={group.term.id} className="student-plan-term"><header><div><span className="admin-eyebrow">{group === nextTerm ? 'PLANNED TERM · NEXT' : 'PLANNED TERM'}</span><h3>{group.term.name}</h3></div><span className="gpa-estimate-button"><span>{group.creditHours} credit hours</span>{group === nextTerm && gpaReport.data && nextCourses.length > 0 && <button type="button" className="admin-primary" onClick={() => setPredictOpen(true)}>Predict GPA</button>}</span></header>
        <div className="student-plan-courses">{group.courses.map((course) => <article key={`${group.term.id}-${course.id}`}><div><strong>{course.code}</strong><span>{course.name}</span></div><small>{course.creditHours} hrs</small></article>)}</div>
      </section>)}</div>
      {plan.waivedCourseCodes?.length > 0 && <div className="student-plan-note"><strong>Approved exit exam</strong><p>{plan.waivedCourseCodes.join(', ')}</p></div>}
    </>}
    {nextTerm && <GpaEstimateDrawer open={predictOpen} onClose={() => setPredictOpen(false)} eyebrow={`PREDICTION · ${String(nextTerm.term.name || '').toUpperCase()}`} title="Predict next term" intro="Your planned courses are filled in. Assume a grade for each one. Nothing is saved." courses={nextCourses} gpa={gpaReport.data} />}
  </section>;
}