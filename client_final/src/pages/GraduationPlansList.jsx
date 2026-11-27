import React, { useCallback, useEffect, useRef, useState } from 'react';
import { advisorApi, coordinatorApi } from '../services/api.js';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';
import ShowMoreList from '../components/ShowMoreList.jsx';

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
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [plans, setPlans] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [decision, setDecision] = useState('');
  const [decisionNote, setDecisionNote] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [savingDecision, setSavingDecision] = useState(false);
  const detailDialogRef = useRef(null);
  const closeDetailRef = useRef(null);
  const decisionDialogRef = useRef(null);
  const returnFocusRef = useRef(null);
  const decisionRef = useRef(decision);
  const savingDecisionRef = useRef(savingDecision);
  decisionRef.current = decision;
  savingDecisionRef.current = savingDecision;

  const load = useCallback(async (current) => {
    setAppliedFilters({ ...current });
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
  useEffect(() => {
    if (!selected) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeDetailRef.current?.focus();
    const handleDialogKeys = (event) => {
      if (event.key === 'Escape' && !savingDecisionRef.current) {
        if (decisionRef.current) setDecision('');
        else setSelected(null);
        return;
      }
      if (event.key === 'Tab') {
        const focusable = [...(detailDialogRef.current?.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])') || []), ...(decisionDialogRef.current?.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])') || [])];
        if (!focusable?.length) return;
        const first = focusable[0]; const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', handleDialogKeys);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleDialogKeys);
      returnFocusRef.current?.focus?.();
    };
  }, [selected]);

  useEffect(() => { if (decision) decisionDialogRef.current?.focus(); }, [decision]);

  const update = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const clearFilters = () => { setFilters(emptyFilters); load(emptyFilters); };
  const activeFilterItems = Object.entries(appliedFilters).filter(([, value]) => value).map(([key, value]) => ({
    key, label: ({ search: 'Search', status: 'Status', advisor: 'Advisor', submittedFrom: 'Submitted from', submittedTo: 'Submitted to' })[key],
    value: key === 'advisor' ? (advisors.find((item) => item.email === value)?.name || value) : value,
    onRemove: () => { const next = { ...appliedFilters, [key]: '' }; setFilters(next); load(next); }
  }));
  const selectedTerms = selected?.terms || [];
  const waivedCourseCodes = selected?.waivedCourseCodes || [];
  const open = async (planId) => {
    returnFocusRef.current = document.activeElement;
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
    <h3>{role === 'coordinator' ? 'Submitted graduation plans' : 'Graduation plans submitted'}</h3>
    <p>{role === 'coordinator' ? 'Find a submitted plan by student ID, Advisor name, or GUC email. Refine results by status or submission date.' : 'Plans you submitted to the Coordinator, with their current status.'}</p>
    </div>
    <div className="filter-menu-toolbar">
      {role === 'coordinator' && <form className="inline-request-search" onSubmit={(event) => { event.preventDefault(); load(filters); }}>
        <label className="admin-field"><span className="sr-only">Search submitted graduation plans</span><input type="search" aria-label="Search submitted graduation plans" value={filters.search} onChange={(event) => update('search', event.target.value)} placeholder="Search by student ID, name, or email" autoComplete="off" /></label>
      </form>}
      <FilterMenu title="Filter graduation plans" activeFilters={activeFilterItems} onClear={clearFilters} onApply={() => load(filters)}>
      <section className="filter-menu-section"><h3>Plan</h3><label className="admin-field">Status<select value={filters.status} onChange={(event) => update('status', event.target.value)}><option value="">All submitted</option><option value="submitted">Awaiting Coordinator decision</option><option value="accepted">Accepted</option></select></label>{role === 'coordinator' && <label className="admin-field">Advisor<select value={filters.advisor} onChange={(event) => update('advisor', event.target.value)}><option value="">All advisors</option>{advisors.map((item) => <option key={item.email} value={item.email}>{item.name} · {item.email}</option>)}</select></label>}</section>
      <section className="filter-menu-section"><h3>Submission date</h3><div className="filter-menu-date-grid"><label className="admin-field">Submitted from<DateInput value={filters.submittedFrom} onChange={(event) => update('submittedFrom', event.target.value)} /></label><label className="admin-field">Submitted to<DateInput value={filters.submittedTo} onChange={(event) => update('submittedTo', event.target.value)} /></label></div></section>
    </FilterMenu><span className="slot-change-result-count">{loading ? 'Loading…' : `${plans.length} ${plans.length === 1 ? 'plan' : 'plans'}`}</span></div>
    <ActiveFilterChips filters={activeFilterItems} />
    {message && <div className="admin-message" role="status">{message}</div>}
    <section className="graduation-plan-results" aria-live="polite">
      <div className="graduation-results-heading"><strong>{loading ? 'Searching plans…' : `${plans.length} ${plans.length === 1 ? 'plan' : 'plans'}`}</strong><span>Submitted plans</span></div>
      <ShowMoreList items={plans} className="graduation-plan-result-list" label="plans" renderItem={(plan) => <article key={plan.id} className="graduation-plan-result">
        <div className="graduation-plan-result-main"><div><h4>{plan.student?.fullName || 'Student'}</h4><p>Student ID: <strong>{plan.student?.studentId || '—'}</strong>{plan.student?.major ? ` · ${plan.student.major}` : ''}</p></div><span className={`graduation-plan-status ${plan.status}`}>{plan.statusLabel}</span></div>
        <div className={`graduation-plan-result-meta${role === 'coordinator' ? '' : ' advisor-plan-result-meta'}`}>{role === 'coordinator' && <span><small>Advisor</small><strong>{plan.advisor?.name || '—'}</strong><small>{plan.advisor?.email || ''}</small></span>}<span><small>Submitted</small><strong>{day(plan.submittedAt)}</strong></span><span><small>Plan</small><strong>{plan.courseCount} courses · {plan.terms.length} terms</strong></span></div>
        <div className="graduation-plan-result-action"><button type="button" className="graduation-view-button" onClick={() => open(plan.id)}>View graduation plan <span aria-hidden="true">›</span></button></div>
      </article>} />
      {!plans.length && <div className="graduation-plan-empty"><strong>{loading ? 'Loading submitted plans' : 'No matching plans'}</strong><p>{loading ? 'Your results will appear here.' : 'Try another student ID, Advisor name, or GUC email.'}</p></div>}
    </section>
    {selected && <div className="graduation-plan-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !decision) setSelected(null); }}>
      <section ref={detailDialogRef} className="graduation-plan-detail graduation-plan-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="graduation-plan-detail-title" tabIndex={-1}>
      <header className="graduation-detail-heading"><div><span className="admin-eyebrow">GRADUATION PLAN</span><h4 id="graduation-plan-detail-title">{selected.student?.fullName || 'Student'} · {selected.student?.studentId || 'ID unavailable'}</h4><p>{selected.statusLabel || selected.status} · submitted {day(selected.submittedAt)} by {selected.advisor?.name || 'the Advisor'}</p></div><button ref={closeDetailRef} type="button" className="graduation-plan-close-button" aria-label="Close graduation plan" onClick={() => { setDecision(''); setSelected(null); }}>×</button></header>
      <div className="graduation-detail-summary"><span>Term limit<strong>{selected.allowedCreditHours ?? '—'} credit hours</strong></span>{waivedCourseCodes.length > 0 && <span>Exit exam approved<strong>{waivedCourseCodes.join(', ')}</strong></span>}</div>
      {selected.decisionNote && <div className="graduation-decision-note"><strong>Coordinator response</strong><p>{selected.decisionNote}</p></div>}
      {selectedTerms.map((group, groupIndex) => <section key={group.term?.id || group.term?._id || groupIndex} className="graduation-detail-term"><div className="graduation-detail-term-heading"><h5>{group.term?.name || 'Academic term'}</h5><span>{group.creditHours ?? 0} credit hours</span></div>
        <div className="graduation-detail-courses">{(group.courses || []).map((course, courseIndex) => <div key={`${group.term?.id || groupIndex}-${course.id || course.code || courseIndex}`} className="graduation-detail-course"><div><strong>{course.code}</strong><span>{course.name}</span></div><small>{course.creditHours} hrs</small></div>)}</div>
      </section>)}
      {!selectedTerms.length && <p>This plan has no assigned courses.</p>}
      {role === 'coordinator' && selected.status === 'submitted' && <div className="graduation-plan-decision-actions"><div><strong>Ready to decide?</strong><span>Acceptance confirms the student can complete the remaining requirements within one year.</span></div><button type="button" className="graduation-accept-button" onClick={() => startDecision('accepted')}>Accept plan</button><button type="button" className="graduation-reject-button" onClick={() => startDecision('rejected')}>Reject plan</button></div>}
      </section>
    </div>}
    {decision && selected && <div className="graduation-decision-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingDecision) setDecision(''); }}><form ref={decisionDialogRef} tabIndex={-1} className="graduation-decision-dialog" role="dialog" aria-modal="true" aria-busy={savingDecision} aria-labelledby="graduation-decision-title" onSubmit={submitDecision}>
      <span className="admin-eyebrow">COORDINATOR DECISION</span><h3 id="graduation-decision-title">{decision === 'accepted' ? 'Accept graduation plan?' : 'Reject graduation plan?'}</h3>
      <p>{decision === 'accepted' ? 'Acceptance confirms that the student can complete the remaining graduation requirements within one year.' : 'Rejection returns this plan to its creating Advisor as a private draft for correction and resubmission.'}</p>
      {decisionError && <div className="graduation-decision-error" role="alert">{decisionError}</div>}
      <label className="admin-field">Response note (required)<textarea rows="4" maxLength={1000} value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} placeholder="Explain the decision for the Advisor and student." /></label>
      <div className="graduation-decision-footer"><span>{decisionNote.length}/1000</span><button type="button" className="admin-secondary" disabled={savingDecision} onClick={() => setDecision('')}>Cancel</button><button type="submit" className={decision === 'accepted' ? 'graduation-accept-button' : 'graduation-reject-button'} disabled={savingDecision || !decisionNote.trim()}>{savingDecision ? 'Saving…' : `Confirm ${decision === 'accepted' ? 'acceptance' : 'rejection'}`}</button></div>
    </form></div>}
  </div>;
}
