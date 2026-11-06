import React, { useCallback, useEffect, useState } from 'react';
import { advisorApi, coordinatorApi } from '../services/api.js';

// Req 110 (Advisor: plans I submitted) and Req 111 (Coordinator: all submitted plans, filterable).
// Drafts are never listed; they stay private to the Advisor who created them.
const day = (value) => (value ? new Date(value).toLocaleString() : '—');
const emptyFilters = { status: '', advisor: '', submittedFrom: '', submittedTo: '' };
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

  return <div className="admin-card">
    <h3>{role === 'coordinator' ? 'Submitted graduation plans' : 'Graduation plans I submitted'}</h3>
    <p>{role === 'coordinator' ? 'Every submitted plan with its status. Filter by status, Advisor or submission date.' : 'Plans you submitted to the Coordinator, with their current status.'}</p>
    <form className="admin-form" onSubmit={(event) => { event.preventDefault(); load(filters); }}>
      <div className="admin-form-grid">
        <label className="admin-field">Status<select value={filters.status} onChange={(event) => update('status', event.target.value)}><option value="">All submitted</option><option value="submitted">Awaiting Coordinator decision</option><option value="accepted">Accepted</option></select></label>
        {role === 'coordinator' && <label className="admin-field">Advisor<select value={filters.advisor} onChange={(event) => update('advisor', event.target.value)}><option value="">All advisors</option>{advisors.map((item) => <option key={item.email} value={item.email}>{item.name} · {item.email}</option>)}</select></label>}
        <label className="admin-field">Submitted from<DateInput value={filters.submittedFrom} onChange={(event) => update('submittedFrom', event.target.value)} /></label>
        <label className="admin-field">Submitted to<DateInput value={filters.submittedTo} onChange={(event) => update('submittedTo', event.target.value)} /></label>
      </div>
      <div className="directory-actions">
        <button className="admin-primary" disabled={loading}>{loading ? 'Loading…' : 'Apply filters'}</button>
        <button type="button" className="admin-secondary" disabled={loading} onClick={() => { setFilters(emptyFilters); load(emptyFilters); }}>Clear</button>
      </div>
    </form>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="admin-table-wrap"><table className="admin-table">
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
    </table></div>
    {selected && <section style={{ marginTop: 16 }}>
      <div className="admin-card-title"><div><h4>{selected.student?.fullName} · {selected.student?.studentId}</h4><p>{selected.statusLabel} · submitted {day(selected.submittedAt)} by {selected.advisor?.name || 'the Advisor'} · up to {selected.allowedCreditHours} credit hours per term{selected.waivedCourseCodes.length ? ` · Exit exam: ${selected.waivedCourseCodes.join(', ')}` : ''}</p></div><button type="button" className="admin-secondary" onClick={() => setSelected(null)}>Close</button></div>
      {selected.terms.map((group) => <div key={group.term.id} className="admin-table-wrap" style={{ marginBottom: 12 }}>
        <table className="admin-table"><thead><tr><th colSpan="2">{group.term.name} · {group.creditHours} credit hours</th></tr></thead>
          <tbody>{group.courses.map((course) => <tr key={`${group.term.id}-${course.id}`}><td><strong>{course.code}</strong> · {course.name}</td><td>{course.creditHours} hrs</td></tr>)}</tbody></table>
      </div>)}
      {!selected.terms.length && <p>This plan has no assigned courses.</p>}
    </section>}
  </div>;
}