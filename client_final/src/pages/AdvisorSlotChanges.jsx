import React, { useCallback, useEffect, useState } from 'react';
import { schedulesApi } from '../services/api.js';

const statusNames = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };

export default function AdvisorSlotChanges({ user }) {
  const [filters, setFilters] = useState({ search: '', status: '', advisorEmail: '', courseId: '', from: '', to: '' });
  const [data, setData] = useState({ requests: [], advisors: [], courses: [], count: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = Object.fromEntries(Object.entries({ ...filters, page: 1, pageSize: 20 }).filter(([, value]) => value !== ''));
      const { data: response } = await schedulesApi.get('/advising-slot-change-requests', { params });
      setData(response); setMessage('');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load slot-change requests.');
    } finally { setLoading(false); }
  }, [filters]);

  useEffect(() => {
    const timer = window.setTimeout(load, filters.search ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, filters.search]);

  const update = (key, value) => { setFilters((current) => ({ ...current, [key]: value })); };
  const clear = () => { setFilters({ search: '', status: '', advisorEmail: '', courseId: '', from: '', to: '' }); };

  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">ADVISING</span><h2>Slot-change requests</h2><p>{user?.role === 'coordinator' ? 'Search and review requests across advising students.' : 'Review requests from your assigned advising students.'}</p></div><button className="admin-secondary" onClick={load} disabled={loading}>Refresh</button></div>
    <div className="admin-card">
      <div className="admin-form-grid">
        <label className="admin-field">Search student ID, name, or course code<input type="search" value={filters.search} onChange={(event) => update('search', event.target.value)} placeholder="e.g. 123456 or CSEN…" /></label>
        <label className="admin-field">Request status<select value={filters.status} onChange={(event) => update('status', event.target.value)}><option value="">All statuses</option>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="admin-field">Advisor<select value={filters.advisorEmail} onChange={(event) => update('advisorEmail', event.target.value)}><option value="">All advisors</option>{data.advisors.map((advisor) => <option key={advisor.id} value={advisor.email}>{advisor.fullName} · {advisor.email}</option>)}</select></label>
        <label className="admin-field">Course<select value={filters.courseId} onChange={(event) => update('courseId', event.target.value)}><option value="">All courses</option>{data.courses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.name}</option>)}</select></label>
        <label className="admin-field">Submitted from<input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => update('from', event.target.value)} /></label>
        <label className="admin-field">Submitted through<input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => update('to', event.target.value)} /></label>
      </div>
      <div className="directory-actions" style={{ marginTop: 12 }}><button type="button" className="admin-secondary" onClick={clear}>Clear search and filters</button></div>
    </div>
    {message && <div className="admin-message" role="alert">{message}</div>}
    <div className="admin-card"><h3>Requests ({data.count})</h3><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Course</th><th>Component</th><th>Current slot</th><th>Submitted</th><th>Status</th><th>Student preference note</th></tr></thead><tbody>
      {data.requests.map((request) => <tr key={request.id}><td>{request.student?.fullName || 'Student'}<br /><small>{request.student?.studentId || '—'}</small></td><td>{request.course?.code || '—'} · {request.course?.name || ''}</td><td>{request.componentType}</td><td>{request.currentSlot ? `${request.currentSlot.groupNumber} · ${request.currentSlot.day} ${request.currentSlot.startTime}–${request.currentSlot.endTime}` : '—'}</td><td>{request.requestedAt ? new Date(request.requestedAt).toLocaleString() : '—'}</td><td>{statusNames[request.status] || request.status}</td><td>{request.preferenceNote ? <span>{request.preferenceNote}</span> : <span className="admin-muted">No preference note provided</span>}</td></tr>)}
      {!data.requests.length && <tr><td colSpan="7">{loading ? 'Loading…' : 'No slot-change requests match these filters.'}</td></tr>}
    </tbody></table></div></div>
  </section>;
}
