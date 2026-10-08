import React, { useEffect, useState } from 'react';
import { advisorApi } from '../services/api.js';

const emptyFilters = {
  advisor: '',
  major: '',
  advisingReason: '',
  scheduleStatus: '',
  pendingRequestType: '',
  search: ''
};

const formatDate = (value) => value ? new Date(value).toLocaleString() : 'Not available';

export default function AdvisorStudents() {
  const [filters, setFilters] = useState(emptyFilters);
  const [students, setStudents] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const load = async (event) => {
    event?.preventDefault();
    setMessage('');
    setLoading(true);
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
      const { data } = await advisorApi.get('/advising-students', { params });
      setStudents(data.students || []);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load advising students.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const updateFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const clearFilters = () => {
    setFilters(emptyFilters);
    setMessage('');
    setLoading(true);
    advisorApi.get('/advising-students')
      .then(({ data }) => setStudents(data.students || []))
      .catch((error) => setMessage(error.response?.data?.message || 'Unable to load advising students.'))
      .finally(() => setLoading(false));
  };

  return <section className="admin-workspace">
    <div className="admin-heading"><div>
      <span className="admin-eyebrow">ADVISING</span>
      <h2>Advising students</h2>
      <p>Search all advising students by student ID, full name, or GUC email. Filters can be combined with search.</p>
    </div></div>

    <form className="admin-card admin-form" onSubmit={load}>
      <div className="admin-form-grid">
        <label className="admin-field">Search
          <input
            value={filters.search}
            onChange={(event) => updateFilter('search', event.target.value)}
            placeholder="e.g. 64-12345, name, or email"
            aria-label="Search by student ID, full name, or GUC email"
          />
        </label>
        <label className="admin-field">Advisor
          <select value={filters.advisor} onChange={(event) => updateFilter('advisor', event.target.value)}>
            <option value="">All advisors</option>
            <option value="me">My assigned students</option>
          </select>
        </label>
        <label className="admin-field">Major
          <select value={filters.major} onChange={(event) => updateFilter('major', event.target.value)}>
            <option value="">All majors</option><option value="CS">CS</option><option value="DMET">DMET</option>
          </select>
        </label>
        <label className="admin-field">Advising reason
          <input value={filters.advisingReason} onChange={(event) => updateFilter('advisingReason', event.target.value)} />
        </label>
        <label className="admin-field">Schedule status
          <input value={filters.scheduleStatus} onChange={(event) => updateFilter('scheduleStatus', event.target.value)} />
        </label>
        <label className="admin-field">Pending request type
          <input value={filters.pendingRequestType} onChange={(event) => updateFilter('pendingRequestType', event.target.value)} />
        </label>
      </div>
      <div className="directory-actions">
        <button className="admin-primary" disabled={loading}>{loading ? 'Loading…' : 'Search students'}</button>
        <button className="admin-secondary" type="button" onClick={clearFilters} disabled={loading}>Clear filters</button>
      </div>
    </form>

    {message && <div className="admin-message" role="alert">{message}</div>}

    <div className="admin-card">
      <h3>{students.length} advising student{students.length === 1 ? '' : 's'}</h3>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr>
            <th>Student</th><th>Major</th><th>Assigned advisor</th><th>Advising reason</th>
            <th>Workflow status</th><th>Schedule status</th><th>Blocking step</th><th>Last updated</th><th>Pending request</th>
          </tr></thead>
          <tbody>{students.map((student) => <tr key={student.id}>
            <td><strong>{student.studentId || 'ID unavailable'}</strong><br />{student.fullName}<br /><small>{student.email}</small></td>
            <td>{student.major || 'Not available'}</td>
            <td>{student.assignedAdvisor
              ? <>{student.assignedAdvisor.fullName}<br /><small>{student.assignedAdvisor.email}</small></>
              : 'Not assigned'}</td>
            <td>{student.advisingReason || 'None'}</td>
            <td>{student.workflowStatus || 'Not available'}</td>
            <td>{student.scheduleStatus || 'Not available'}</td>
            <td>{student.blockingStep || 'None'}</td>
            <td>{formatDate(student.lastUpdatedAt)}</td>
            <td>{student.pendingRequestType || 'None'}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {!students.length && <p>{loading ? 'Loading advising students…' : 'No advising students match these filters.'}</p>}
    </div>
  </section>;
}