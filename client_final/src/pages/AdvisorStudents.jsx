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
  useEffect(() => {
    if (!selectedStudent) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') { setShowGraduationPlan(false); setSelectedStudent(null); } };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [selectedStudent]);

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
    if (showGraduationPlan) return <section className="advisor-info-modal-overlay" role="presentation" onClick={() => setShowGraduationPlan(false)}><div className="advisor-info-modal advisor-graduation-modal" role="dialog" aria-modal="true" aria-label={`Graduation plan for ${selectedStudent.fullName}`} onClick={(event) => event.stopPropagation()}><GraduationPlan student={selectedStudent} onBack={() => setShowGraduationPlan(false)} /></div></section>;
    return <section className="advisor-student-modal-overlay" role="presentation" onClick={() => setSelectedStudent(null)}>
      <div className="advisor-student-modal admin-card" role="dialog" aria-modal="true" aria-labelledby="advisor-student-title" onClick={(event) => event.stopPropagation()}>
        <header className="advisor-student-modal-heading"><div><span className="admin-eyebrow">STUDENT DETAILS</span><h2 id="advisor-student-title">{selectedStudent.fullName}</h2><p>{selectedStudent.studentId || 'Student ID unavailable'} · {selectedStudent.email}</p></div><button className="slot-change-modal-close" type="button" aria-label="Close student details" onClick={() => setSelectedStudent(null)}>×</button></header>
        <div className="advisor-student-modal-actions">
          {isMyStudent && <button className="admin-primary" type="button" onClick={() => setShowGraduationPlan(true)}>Graduation plan</button>}
          {!isMyStudent && <span className="advisor-student-readonly">Graduation plan actions are available only for your assigned students.</span>}
        </div>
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
        {isMyStudent && <ExtraHoursRequestPanel student={selectedStudent} />}
        {isMyStudent && <SlotChangeRequestsPanel mode="staff" studentId={selectedStudent.studentId} />}
      </div>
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

    <div className="admin-card advisor-students-list-card">
      <div className="advisor-students-list-heading"><h3>Advising students</h3><span>{students.length} result{students.length === 1 ? '' : 's'}</span></div>
      <div className="advisor-student-list">
        {students.map((student) => <article className="advisor-student-row" key={student.id}>
          <div className="advisor-student-identity"><strong>{student.fullName}</strong><span>{student.studentId || 'ID unavailable'} · {student.major || 'Major unavailable'}</span></div>
          <span className="advisor-student-status">{student.scheduleStatus || student.workflowStatus || 'Status unavailable'}</span>
          <button className="admin-secondary" type="button" onClick={() => openStudent(student)} aria-label={`View details for ${student.fullName}`}>View details</button>
        </article>)}
      </div>
      {!students.length && <p>{loading ? 'Loading advising students…' : 'No advising students match these filters.'}</p>}
    </div>
    <GraduationPlansList role="advisor" />
  </section>;
}
