import React, { useCallback, useEffect, useState } from 'react';
import { coordinatorApi } from '../services/api.js';

const initial = { search: '', advisor: '', decision: '', settlementOption: '', settlementStatus: '' };
const display = (value) => value || '—';

export default function ExtraHoursRequests() {
  const [filters, setFilters] = useState(initial);
  const [requests, setRequests] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
      const { data } = await coordinatorApi.get('/extra-hours-requests', { params });
      setRequests(data.requests || []); setAdvisors(data.advisors || []); setMessage('');
    } catch (error) { setRequests([]); setMessage(error.response?.data?.message || 'Unable to load extra-hours requests.'); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => { const timer = window.setTimeout(load, filters.search.trim() ? 250 : 0); return () => window.clearTimeout(timer); }, [load, filters.search]);
  const update = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  return <div className="admin-card">
    <h3>Extra-hours requests</h3>
    <p>Search by student ID and combine filters for the requesting Advisor, Coordinator decision, and settlement.</p>
    <div className="admin-form"><div className="admin-form-grid">
      <label className="admin-field">Student ID<input maxLength={100} value={filters.search} onChange={(event) => update('search', event.target.value)} placeholder="Search student ID" /></label>
      <label className="admin-field">Requesting Advisor<select value={filters.advisor} onChange={(event) => update('advisor', event.target.value)}><option value="">All advisors</option>{advisors.map((advisor) => <option key={advisor.email} value={advisor.email}>{advisor.name} · {advisor.email}</option>)}</select></label>
      <label className="admin-field">Coordinator decision<select value={filters.decision} onChange={(event) => update('decision', event.target.value)}><option value="">All decisions</option><option value="requiresAction">Requires action</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>
      <label className="admin-field">Settlement option<select value={filters.settlementOption} onChange={(event) => update('settlementOption', event.target.value)}><option value="">All options</option><option value="wallet">Wallet</option><option value="gateway">Payment gateway</option><option value="deferred">Deferred</option></select></label>
      <label className="admin-field">Settlement status<select value={filters.settlementStatus} onChange={(event) => update('settlementStatus', event.target.value)}><option value="">All statuses</option><option>Awaiting Payment Choice</option><option>Paid</option><option>Deferred to Next Installment</option><option>Failed</option><option>Cancelled</option><option>Refunded</option></select></label>
    </div><div className="directory-actions"><button type="button" className="admin-secondary" onClick={() => setFilters(initial)}>Clear filters</button>{loading && <span role="status">Updating results…</span>}</div></div>
    {message && <div className="admin-message" role="alert">{message}</div>}
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Submitted</th><th>Student</th><th>Requesting Advisor</th><th>Courses and requested hours</th><th>Coordinator decision</th><th>Settlement</th><th>Reason / note</th></tr></thead><tbody>
      {requests.map((request) => <tr key={request._id}><td>{request.createdAt ? new Date(request.createdAt).toLocaleString() : '—'}</td><td>{request.student?.fullName || 'Student'}<br /><small>{request.studentId || request.student?.studentId}</small></td><td>{display(request.requestedBy?.name)}<br /><small>{display(request.requestedBy?.email)}</small></td><td>{(request.extraHours?.courses || []).map((course) => <div key={course.courseCode}>{course.courseCode} · {course.creditHours} hrs · EGP {Number(course.pricePerHour || 0).toLocaleString()}/hr</div>)}<strong>Requested: {request.extraHours?.requestedAmount || request.extraHours?.amount || 0} hours</strong></td><td>{request.status}{request.decidedByName && <><br /><small>{request.decidedByName}</small></>}</td><td>{display(request.extraHours?.settlementOption)}<br /><small>{display(request.extraHours?.paymentStatus)}</small></td><td>{request.details || request.decisionNote || '—'}</td></tr>)}
      {!requests.length && <tr><td colSpan="7">{loading ? 'Loading extra-hours requests…' : 'No extra-hours requests match these filters.'}</td></tr>}
    </tbody></table></div>
  </div>;
}
