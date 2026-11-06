import React, { useEffect, useState } from 'react';
import { advisorApi } from '../services/api.js';
import GraduationPlan from './GraduationPlan.jsx';
import GraduationPlansList from './GraduationPlansList.jsx';
import SlotChangeRequestsPanel from './SlotChangeRequestsPanel.jsx';
import ExtraHoursRequestPanel from './ExtraHoursRequestPanel.jsx';

// A plain text box (written with createElement so this file can be shared as text in chat).
const TextInput = (props) => React.createElement('input', props);

const emptyFilters = {
  advisor: '',
  major: '',
  advisingReason: '',
  scheduleStatus: '',
  pendingRequestType: '',
  search: ''
};

const formatDate = (value) => value ? new Date(value).toLocaleString() : 'Not available';

export default function AdvisorStudents({ user }) {
  const [filters, setFilters] = useState(emptyFilters);
  const [students, setStudents] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [showGraduationPlan, setShowGraduationPlan] = useState(false);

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

  const openStudent = async (student) => {
    setMessage('');
    setShowGraduationPlan(false);
    setSelectedStudent({ ...student, updatedAt: student.lastUpdatedAt });
    try {
      const { data } = await advisorApi.get(`/students/${encodeURIComponent(student.id)}`);
      setSelectedStudent(data.student);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Some student details could not be loaded. Showing the available list details.');
    }
  };

  if (selectedStudent) {
    const isMyStudent = String(selectedStudent.assignedAdvisor?.email || selectedStudent.assignedAdvisorEmail || '').toLowerCase() === String(user.email || '').toLowerCase();
    if (showGraduationPlan) return <GraduationPlan student={selectedStudent} onBack={() => setShowGraduationPlan(false)} />;
    return <section className="admin-workspace">
      <div className="admin-heading"><div>
        <span className="admin-eyebrow">ADVISING</span>
        <h2>{selectedStudent.fullName}</h2>
        <p>{selectedStudent.studentId || 'Student ID unavailable'} · {selectedStudent.email}</p>
      </div></div>
      <div className="admin-card advisor-student-detail">
        <button className="admin-secondary" type="button" onClick={() => setSelectedStudent(null)}>Back to students</button>
        {isMyStudent && <button className="admin-primary" type="button" onClick={() => setShowGraduationPlan(true)}>Graduation plan</button>}
        {!isMyStudent && <div className="admin-message" role="alert">You cannot set a graduation plan for this student because you are not their advisor.</div>}
        <dl>
          <dt>Major</dt><dd>{selectedStudent.major || 'Not available'}</dd>
          <dt>Current semester</dt><dd>{selectedStudent.currentSemester || 'Not available'}</dd>
          <dt>Study group</dt><dd>{selectedStudent.studyGroup || 'Not available'}</dd>
          <dt>Academic standing</dt><dd>{selectedStudent.academicStanding || 'Not available'}</dd>
          <dt>Assigned advisor</dt><dd>{selectedStudent.assignedAdvisor?.fullName || selectedStudent.assignedAdvisorEmail || 'Not assigned'}</dd>
          <dt>Workflow status</dt><dd>{selectedStudent.workflowStatus || 'Not available'}</dd>
          <dt>Blocking step</dt><dd>{selectedStudent.blockingStep || 'None'}</dd>
          <dt>Last updated</dt><dd>{formatDate(selectedStudent.updatedAt)}</dd>
        </dl>
      </div>
      {isMyStudent && <ExtraHoursRequestPanel student={selectedStudent} />}
      {isMyStudent && <SlotChangeRequestsPanel mode="staff" studentId={selectedStudent.studentId} />}
    </section>;
  }

  return <section className="admin-workspace">
    <div className="admin-heading"><div>
      <span className="admin-eyebrow">ADVISING</span>
      <h2>Advising students</h2>
      <p>Search all advising students by student ID, full name, or GUC email. Filters can be combined with search.</p>
    </div></div>

    <form className="admin-card admin-form" onSubmit={load}>
      <div className="admin-form-grid">
        <label className="admin-field">Search
          <TextInput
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
          <TextInput value={filters.advisingReason} onChange={(event) => updateFilter('advisingReason', event.target.value)} />
        </label>
        <label className="admin-field">Schedule status
          <TextInput value={filters.scheduleStatus} onChange={(event) => updateFilter('scheduleStatus', event.target.value)} />
        </label>
        <label className="admin-field">Pending request type
          <TextInput value={filters.pendingRequestType} onChange={(event) => updateFilter('pendingRequestType', event.target.value)} />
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
            <td><strong>{student.studentId || 'ID unavailable'}</strong><br />{student.fullName}<br /><small>{student.email}</small><br /><button className="admin-secondary" type="button" onClick={() => openStudent(student)} aria-label={`View details for ${student.fullName}`}>View details</button></td>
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
    <GraduationPlansList role="advisor" />
  </section>;
}