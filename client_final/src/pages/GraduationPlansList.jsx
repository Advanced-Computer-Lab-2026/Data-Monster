import React, { useCallback, useEffect, useState } from 'react';
import { advisorApi, coordinatorApi } from '../services/api.js';

// Req 110 (Advisor: plans I submitted) and Req 111 (Coordinator: all submitted plans, filterable).
// Drafts are never listed; they stay private to the Advisor who created them.
const day = (value) => (value ? new Date(value).toLocaleString() : '—');
const emptyFilters = { search: '', status: '', advisor: '', submittedFrom: '', submittedTo: '' };
// A plain date picker (written with createElement so the file can be shared as text in chat).
const DateInput = ({ value, onChange }) => React.createElement('input', { type: 'date', value, onChange });

export default function GraduationPlansList({ role = 'coordinator' }) {
  const client = role === 'coordinator' ? coordinatorApi : advisorApi;
  const base = role === 'coordinator' ? '/graduation-plans' : '/graduation-plans/submitted';
  const [filters, setFilters] = useState(emptyFilters);
  const [plans, setPlans] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [decision, setDecision] = useState('');
  const [decisionNote, setDecisionNote] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [savingDecision, setSavingDecision] = useState(false);

  const load = useCallback(async (current) => {
    setLoading(true); setMessage('');
    try {
      const params = Object.fromEntries(Object.entries(current).filter(([, value]) => value));
      const { data } = await client.get(base, { params });
      setPlans(data.plans || []);
      if (data.advisors?.length) setAdvisors(data.advisors);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load graduation plans.'); }
    finally { setLoading(false); }
  }, [base, client]);
  useEffect(() => { load(emptyFilters); }, [load]);

  const update = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const open = async (planId) => {
    try { const { data } = await client.get(`${base}/${planId}`); setSelected(data.plan); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to open the plan.'); }
  };
  const startDecision = (value) => { setDecision(value); setDecisionNote(''); setDecisionError(''); setMessage(''); };
  const submitDecision = async (event) => {
    event.preventDefault();
    if (!selected || !decision || !decisionNote.trim()) return;
    setSavingDecision(true); setMessage('');
    try {
      const { data } = await coordinatorApi.patch(`/graduation-plans/${selected.id}/decision`, { decision, note: decisionNote.trim() });
      setSelected(null); setDecision(''); setDecisionError(''); await load(filters); setMessage(data.message);
    } catch (error) { setDecisionError(error.response?.data?.message || error.message || 'Unable to record the graduation-plan decision.'); }
    finally { setSavingDecision(false); }
  };

  return <div className={`admin-card graduation-plans-page ${role === 'coordinator' ? 'coordinator-plans-page' : ''}`}>
    <div className="graduation-plans-heading">
    <h3>{role === 'coordinator' ? 'Submitted graduation plans' : 'Graduation plans I submitted'}</h3>
    <p>{role === 'coordinator' ? 'Find a submitted plan by student ID, Advisor name, or GUC email. Refine results by status or submission date.' : 'Plans you submitted to the Coordinator, with their current status.'}</p>
    </div>
    <form className="admin-form" onSubmit={(event) => { event.preventDefault(); load(filters); }}>
      {role === 'coordinator' && <div className="graduation-search-row"><label className="graduation-search-box"><span aria-hidden="true">⌕</span><input type="search" aria-label="Search submitted plans" value={filters.search} onChange={(event) => update('search', event.target.value)} placeholder="Student ID, Advisor name, or GUC email" autoComplete="off" /><button type="button" className="graduation-search-clear" aria-label="Clear search" onClick={() => { const cleared = { ...filters, search: '' }; setFilters(cleared); load(cleared); }} disabled={!filters.search}>×</button></label><button className="graduation-search-button" disabled={loading}>{loading ? 'Searching…' : 'Search'}</button></div>}
      <details className="graduation-plan-filters" open={role !== 'coordinator'}>
        <summary>{role === 'coordinator' ? 'More filters' : 'Filter plans'}</summary>
        <div className="admin-form-grid">
        <label className="admin-field">Status<select value={filters.status} onChange={(event) => update('status', event.target.value)}><option value="">All submitted</option><option value="submitted">Awaiting Coordinator decision</option><option value="accepted">Accepted</option></select></label>
        {role === 'coordinator' && <label className="admin-field">Advisor<select value={filters.advisor} onChange={(event) => update('advisor', event.target.value)}><option value="">All advisors</option>{advisors.map((item) => <option key={item.email} value={item.email}>{item.name} · {item.email}</option>)}</select></label>}
        <label className="admin-field">Submitted from<DateInput value={filters.submittedFrom} onChange={(event) => update('submittedFrom', event.target.value)} /></label>
        <label className="admin-field">Submitted to<DateInput value={filters.submittedTo} onChange={(event) => update('submittedTo', event.target.value)} /></label>
        </div>
        <div className="directory-actions">
          <button className="admin-primary" disabled={loading}>{loading ? 'Loading…' : 'Apply filters'}</button>
          <button type="button" className="admin-secondary" disabled={loading} onClick={() => { setFilters(emptyFilters); load(emptyFilters); }}>Clear all</button>
        </div>
      </details>
    </form>
    {message && <div className="admin-message" role="status">{message}</div>}
    {role === 'coordinator' ? <section className="graduation-plan-results" aria-live="polite">
      <div className="graduation-results-heading"><strong>{loading ? 'Searching plans…' : `${plans.length} ${plans.length === 1 ? 'plan' : 'plans'}`}</strong><span>Submitted plans</span></div>
      {plans.map((plan) => <article key={plan.id} className="graduation-plan-result">
        <div className="graduation-plan-result-main"><div><h4>{plan.student?.fullName || 'Student'}</h4><p>Student ID: <strong>{plan.student?.studentId || '—'}</strong>{plan.student?.major ? ` · ${plan.student.major}` : ''}</p></div><span className={`graduation-plan-status ${plan.status}`}>{plan.statusLabel}</span></div>
        <div className="graduation-plan-result-meta"><span><small>Advisor</small><strong>{plan.advisor?.name || '—'}</strong><small>{plan.advisor?.email || ''}</small></span><span><small>Submitted</small><strong>{day(plan.submittedAt)}</strong></span><span><small>Plan</small><strong>{plan.courseCount} courses · {plan.terms.length} terms</strong></span></div>
        <div className="graduation-plan-result-action"><button type="button" className="graduation-view-button" onClick={() => open(plan.id)}>View graduation plan <span aria-hidden="true">›</span></button></div>
      </article>)}
      {!plans.length && <div className="graduation-plan-empty"><strong>{loading ? 'Loading submitted plans' : 'No matching plans'}</strong><p>{loading ? 'Your results will appear here.' : 'Try another student ID, Advisor name, or GUC email.'}</p></div>}
    </section> : <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>Student</th>{role === 'coordinator' && <th>Advisor</th>}<th>Submitted</th><th>Status</th><th>Courses</th><th>Action</th></tr></thead>
      <tbody>
        {plans.map((plan) => <tr key={plan.id}>
          <td>{plan.student?.fullName || 'Student'} · {plan.student?.studentId || ''}</td>
          {role === 'coordinator' && <td>{plan.advisor?.name || '—'}<br /><small>{plan.advisor?.email || ''}</small></td>}
          <td>{day(plan.submittedAt)}</td>
          <td>{plan.statusLabel}</td>
          <td>{plan.courseCount} across {plan.terms.length} term{plan.terms.length === 1 ? '' : 's'}</td>
          <td><button type="button" className="admin-secondary" onClick={() => open(plan.id)}>View plan</button></td>
        </tr>)}
        {!plans.length && <tr><td colSpan={role === 'coordinator' ? 6 : 5}>No submitted graduation plans match.</td></tr>}
      </tbody>
    </table></div>}
    {selected && <section className="graduation-plan-detail">
      <div className="graduation-detail-heading"><div><span className="admin-eyebrow">GRADUATION PLAN</span><h4>{selected.student?.fullName} · {selected.student?.studentId}</h4><p>{selected.statusLabel} · submitted {day(selected.submittedAt)} by {selected.advisor?.name || 'the Advisor'}</p></div><button type="button" className="admin-secondary" onClick={() => setSelected(null)}>Close</button></div>
      <div className="graduation-detail-summary"><span>Term limit<strong>{selected.allowedCreditHours} credit hours</strong></span>{selected.waivedCourseCodes.length > 0 && <span>Exit exam approved<strong>{selected.waivedCourseCodes.join(', ')}</strong></span>}</div>
      {selected.decisionNote && <div className="graduation-decision-note"><strong>Coordinator response</strong><p>{selected.decisionNote}</p></div>}
      {selected.terms.map((group) => <section key={group.term.id} className="graduation-detail-term"><div className="graduation-detail-term-heading"><h5>{group.term.name}</h5><span>{group.creditHours} credit hours</span></div>
        <div className="graduation-detail-courses">{group.courses.map((course) => <div key={`${group.term.id}-${course.id}`} className="graduation-detail-course"><div><strong>{course.code}</strong><span>{course.name}</span></div><small>{course.creditHours} hrs</small></div>)}</div>
      </section>)}
      {!selected.terms.length && <p>This plan has no assigned courses.</p>}
      {role === 'coordinator' && selected.status === 'submitted' && <div className="graduation-plan-decision-actions"><div><strong>Ready to decide?</strong><span>Acceptance confirms the student can complete the remaining requirements within one year.</span></div><button type="button" className="graduation-accept-button" onClick={() => startDecision('accepted')}>Accept plan</button><button type="button" className="graduation-reject-button" onClick={() => startDecision('rejected')}>Reject plan</button></div>}
    </section>}
    {decision && selected && <div className="graduation-decision-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingDecision) setDecision(''); }}><form className="graduation-decision-dialog" role="dialog" aria-modal="true" aria-labelledby="graduation-decision-title" onSubmit={submitDecision}>
      <span className="admin-eyebrow">COORDINATOR DECISION</span><h3 id="graduation-decision-title">{decision === 'accepted' ? 'Accept graduation plan?' : 'Reject graduation plan?'}</h3>
      <p>{decision === 'accepted' ? 'Acceptance confirms that the student can complete the remaining graduation requirements within one year.' : 'Rejection returns this plan to its creating Advisor as a private draft for correction and resubmission.'}</p>
      {decisionError && <div className="graduation-decision-error" role="alert">{decisionError}</div>}
      <label className="admin-field">Response note (required)<textarea rows="4" maxLength={1000} value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} placeholder="Explain the decision for the Advisor and student." /></label>
      <div className="graduation-decision-footer"><span>{decisionNote.length}/1000</span><button type="button" className="admin-secondary" disabled={savingDecision} onClick={() => setDecision('')}>Cancel</button><button className={decision === 'accepted' ? 'graduation-accept-button' : 'graduation-reject-button'} disabled={savingDecision || !decisionNote.trim()}>{savingDecision ? 'Saving…' : `Confirm ${decision === 'accepted' ? 'acceptance' : 'rejection'}`}</button></div>
    </form></div>}
  </div>;
}
