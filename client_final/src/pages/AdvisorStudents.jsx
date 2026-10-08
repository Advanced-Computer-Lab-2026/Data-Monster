import React, { useEffect, useState } from 'react';
import { advisorApi } from '../services/api.js';

export default function AdvisorStudents() {
  const [filters, setFilters] = useState({ advisor: 'me', major: '', advisingReason: '', scheduleStatus: '', pendingRequestType: '' });
  const [students, setStudents] = useState([]);
  const [message, setMessage] = useState('');
  const load = async (event) => {
    event?.preventDefault(); setMessage('');
    try { const { data } = await advisorApi.get('/advising-students', { params: Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) }); setStudents(data.students || []); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load advising students.'); }
  };
  useEffect(() => { load(); }, []);
  return <section className="admin-workspace"><div className="admin-heading"><div><span className="admin-eyebrow">ADVISING</span><h2>Advising students</h2><p>Filter advising students by advisor, major, advising reason, schedule status, or pending request type.</p></div></div>
    <form className="admin-card admin-form" onSubmit={load}><div className="admin-form-grid">
      <label className="admin-field">Advisor<select value={filters.advisor} onChange={(event) => setFilters({ ...filters, advisor: event.target.value })}><option value="me">My assigned students</option><option value="">All advisors</option></select></label>
      <label className="admin-field">Major<select value={filters.major} onChange={(event) => setFilters({ ...filters, major: event.target.value })}><option value="">All majors</option><option value="CS">CS</option><option value="DMET">DMET</option></select></label>
      <label className="admin-field">Advising reason<input value={filters.advisingReason} onChange={(event) => setFilters({ ...filters, advisingReason: event.target.value })} /></label>
      <label className="admin-field">Schedule status<input value={filters.scheduleStatus} onChange={(event) => setFilters({ ...filters, scheduleStatus: event.target.value })} /></label>
      <label className="admin-field">Pending request type<input value={filters.pendingRequestType} onChange={(event) => setFilters({ ...filters, pendingRequestType: event.target.value })} /></label>
    </div><button className="admin-primary">Apply filters</button></form>
    {message && <div className="admin-message" role="alert">{message}</div>}
    <div className="admin-card"><h3>{students.length} advising student{students.length === 1 ? '' : 's'}</h3><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Major</th><th>Advisor</th><th>Advising reason</th><th>Schedule status</th><th>Pending request</th></tr></thead><tbody>{students.map((student) => <tr key={student.id}><td><strong>{student.studentId}</strong><br />{student.fullName}</td><td>{student.major}</td><td>{student.assignedAdvisor?.fullName || 'Not assigned'}</td><td>{student.advisingReason || 'None'}</td><td>{student.scheduleStatus || 'Not available'}</td><td>{student.pendingRequestType || 'None'}</td></tr>)}</tbody></table></div>{!students.length && <p>No advising students match these filters.</p>}</div>
  </section>;
}
