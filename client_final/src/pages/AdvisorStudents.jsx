import React, { useEffect, useState } from 'react';
import { advisorApi } from '../services/api.js';
import GraduationPlan from './GraduationPlan.jsx';
import GraduationPlansList from './GraduationPlansList.jsx';
import SlotChangeRequestsPanel from './SlotChangeRequestsPanel.jsx';
import ExtraHoursRequestPanel from './ExtraHoursRequestPanel.jsx';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';
import ShowMoreList from '../components/ShowMoreList.jsx';
import GpaBadge from '../components/GpaBadge.jsx';
import { useGpaOverview, useStudentGpa } from '../hooks/useGpa.js';
import { formatGpa } from '../utils/gpa.js';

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

export default function AdvisorStudents({ user, onContactStudent }) {
  const [filters, setFilters] = useState(emptyFilters);
  const [draftFilters, setDraftFilters] = useState(emptyFilters);
  const [students, setStudents] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState(null);
  // Only the advisor's own assigned students are in the overview, so others get no badge.
  const gpaOverview = useGpaOverview(true);
  const gpaFor = (student) => gpaOverview.get(String(student?.id)) || gpaOverview.get(String(student?.studentId)) || null;
  const selectedGpa = useStudentGpa(selectedStudent && gpaFor(selectedStudent) ? selectedStudent.id : '');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [showGraduationPlan, setShowGraduationPlan] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const detailsPanelRef = useDialogFocus(Boolean(selectedStudent), () => { setSelectedStudent(null); setShowGraduationPlan(false); setMessage(''); });

  const load = async (currentFilters = filters) => {
    setMessage('');
    setLoading(true);
    try {
      const params = Object.fromEntries(Object.entries(currentFilters).filter(([, value]) => value));
      const { data } = await advisorApi.get('/advising-students', { params });
      setStudents(data.students || []);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load advising students.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);
  const updateFilter = (key, value) => setDraftFilters((current) => ({ ...current, [key]: value }));
  const applyFilters = () => {
    const next = { ...draftFilters, search: draftFilters.search.trim() };
    setFilters(next);
    setMessage('');
    load(next);
  };
  const clearFilters = () => {
    setFilters(emptyFilters);
    setDraftFilters(emptyFilters);
    setMessage('');
    setLoading(true);
    advisorApi.get('/advising-students')
      .then(({ data }) => setStudents(data.students || []))
      .catch((error) => setMessage(error.response?.data?.message || 'Unable to load advising students.'))
      .finally(() => setLoading(false));
  };
  const activeFilterItems = Object.entries(filters).filter(([, value]) => value).map(([key, value]) => ({
    key, label: ({ advisor: 'Advisor', major: 'Major', advisingReason: 'Reason', scheduleStatus: 'Schedule status', pendingRequestType: 'Pending request', search: 'Search' })[key], value,
    onRemove: () => { const next = { ...filters, [key]: '' }; setFilters(next); setDraftFilters(next); load(next); }
  }));

  const openStudent = async (student) => {
    setMessage('');
    setShowGraduationPlan(false);
    setDetailsLoading(true);
    setSelectedStudent({ ...student, updatedAt: student.lastUpdatedAt });
    try {
      const { data } = await advisorApi.get(`/students/${encodeURIComponent(student.id)}`);
      setSelectedStudent(data.student);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Some student details could not be loaded. Showing the available list details.');
    } finally {
      setDetailsLoading(false);
    }
  };

  return <section className="admin-workspace advisor-students-page">
    <div className="admin-heading advisor-students-page-heading"><div>
      <span className="admin-eyebrow">ADVISING</span>
      <h2>Advising students</h2>
    </div></div>

    <div className="directory-filter-toolbar advisor-student-filter-toolbar">
      <form className="directory-search-toolbar" onSubmit={(event) => { event.preventDefault(); applyFilters(); }}>
        <label className="admin-field directory-search-field">Search by name, student ID, or email
          <TextInput type="search" value={draftFilters.search} onChange={(event) => updateFilter('search', event.target.value)} placeholder="e.g. Mariam Adel, 64-12345, or student@guc.edu.eg" aria-label="Search by name, student ID, or email" />
        </label>
        <button type="submit" className="admin-secondary">Search</button>
      </form>
      <FilterMenu title="Filter advising students" activeFilters={activeFilterItems} onClear={clearFilters} onApply={applyFilters}>
        <section className="filter-menu-section"><h3>Advising and schedule</h3>
        <label className="admin-field">Advisor
          <select value={draftFilters.advisor} onChange={(event) => updateFilter('advisor', event.target.value)}>
            <option value="">All advisors</option>
            <option value="me">My assigned students</option>
          </select>
        </label>
        <label className="admin-field">Major
          <select value={draftFilters.major} onChange={(event) => updateFilter('major', event.target.value)}>
            <option value="">All majors</option><option value="CS">CS</option><option value="DMET">DMET</option>
          </select>
        </label>
        <label className="admin-field">Advising reason
          <TextInput value={draftFilters.advisingReason} onChange={(event) => updateFilter('advisingReason', event.target.value)} />
        </label>
        <label className="admin-field">Schedule status
          <TextInput value={draftFilters.scheduleStatus} onChange={(event) => updateFilter('scheduleStatus', event.target.value)} />
        </label>
        <label className="admin-field">Pending request type
          <TextInput value={draftFilters.pendingRequestType} onChange={(event) => updateFilter('pendingRequestType', event.target.value)} />
        </label>
      </section>
      </FilterMenu>
      <span className="slot-change-result-count advisor-student-result-count">{loading ? 'Searching…' : `${students.length} students`}</span>
    </div>
    <ActiveFilterChips filters={activeFilterItems} />

    {message && <div className="admin-message" role="alert">{message}</div>}

    <div className="admin-card advisor-students-list-card">
      <div className="advisor-students-list-heading"><h3>Advising students</h3><span>{students.length} result{students.length === 1 ? '' : 's'}</span></div>
      <ShowMoreList items={students} className="advisor-student-list" label="students" renderItem={(student) => <article className="advisor-student-row" key={student.id}>
          <div className="advisor-student-identity"><strong>{student.fullName}</strong><span>{student.studentId || 'ID unavailable'} · {student.major || 'Major unavailable'}</span></div>
          <span className="advisor-student-status">{student.scheduleStatus || student.workflowStatus || 'Status unavailable'}<GpaBadge className="gpa-row-badge" status={gpaFor(student)?.status} gpa={gpaFor(student)?.calculated} /></span>
          {String(student.assignedAdvisor?.email || '').toLowerCase() === String(user.email || '').toLowerCase() && <button className="admin-secondary" type="button" onClick={() => onContactStudent?.(student)}>Contact student</button>}
          <button className="admin-secondary" type="button" onClick={() => openStudent(student)} aria-label={`View details for ${student.fullName}`}>View details</button>
        </article>} />
      {!students.length && <div className="advisor-students-empty" role="status"><strong>{loading ? 'Loading students…' : 'No students found'}</strong>{!loading && <span>Try changing your search or filters.</span>}</div>}
    </div>
    <GraduationPlansList role="advisor" />
    {selectedStudent && (() => {
      const isMyStudent = String(selectedStudent.assignedAdvisor?.email || selectedStudent.assignedAdvisorEmail || '').toLowerCase() === String(user.email || '').toLowerCase();
      return <div className="filter-menu-overlay advisor-student-details-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSelectedStudent(null); setShowGraduationPlan(false); setMessage(''); } }}>
        <aside ref={detailsPanelRef} tabIndex={-1} className="filter-menu-panel advisor-student-details-drawer" role="dialog" aria-modal="true" aria-labelledby="advisor-student-details-title">
          <header className="filter-menu-header"><div><span className="admin-eyebrow">STUDENT DETAILS</span><h2 id="advisor-student-details-title">{showGraduationPlan ? 'Graduation plan' : selectedStudent.fullName}</h2><p>{selectedStudent.studentId || 'Student ID unavailable'} · {selectedStudent.email || ''}</p></div><button type="button" className="filter-menu-close" aria-label="Close student details" onClick={() => { setSelectedStudent(null); setShowGraduationPlan(false); setMessage(''); }}>×</button></header>
          <div className="filter-menu-content advisor-student-details-content">
            {showGraduationPlan ? <GraduationPlan student={selectedStudent} onBack={() => setShowGraduationPlan(false)} /> : <>
              {message && <div className="admin-message" role="status">{message}</div>}
              {detailsLoading && <div className="admin-message" role="status">Loading the full student record…</div>}
              <section className="admin-card advisor-student-profile-card" aria-label="Student profile">
                <div className="advisor-student-profile-top"><span className="advisor-student-avatar" aria-hidden="true">{selectedStudent.fullName?.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'S'}</span><div><span className="admin-eyebrow">STUDENT PROFILE</span><h3>{selectedStudent.fullName}</h3><p>{selectedStudent.studentId || 'ID unavailable'} · {selectedStudent.email}</p></div><span className="advisor-student-profile-status">{selectedStudent.scheduleStatus || selectedStudent.workflowStatus || 'Status unavailable'}</span></div>
                <dl className="advisor-student-details-grid"><div><dt>Major</dt><dd>{selectedStudent.major || 'Not available'}</dd></div><div><dt>Current semester</dt><dd>{selectedStudent.currentSemester || 'Not available'}</dd></div><div><dt>Study group</dt><dd>{selectedStudent.studyGroup || 'Not available'}</dd></div><div><dt>Academic standing</dt><dd>{selectedStudent.academicStanding || 'Not available'}</dd></div><div><dt>Assigned advisor</dt><dd>{selectedStudent.assignedAdvisor?.fullName || selectedStudent.assignedAdvisorEmail || 'Not assigned'}</dd></div><div><dt>Blocking step</dt><dd>{selectedStudent.blockingStep || 'None'}</dd></div><div><dt>Last updated</dt><dd>{formatDate(selectedStudent.updatedAt)}</dd></div></dl>
                {isMyStudent && selectedGpa.data && <section className={`gpa-advisor-panel${['probation', 'atRisk'].includes(selectedGpa.data.status?.key) ? '' : ' is-calm'}`} aria-label="Calculated GPA">
                  <strong>Calculated GPA {formatGpa(selectedGpa.data.calculated)} · {selectedGpa.data.status?.label} <span className="gpa-term-chip">(recorded {formatGpa(selectedGpa.data.stored)})</span></strong>
                  <span>{!selectedGpa.data.probationTarget ? 'No current-term courses are recorded yet, so there is no probation target.'
                    : selectedGpa.data.probationTarget.state === 'target' ? `Needs an average better than ${formatGpa(selectedGpa.data.probationTarget.requiredBelow)} over ${selectedGpa.data.probationTarget.currentHours} hours this term to stay below 3.71.`
                      : selectedGpa.data.probationTarget.state === 'unreachable' ? `Even top grades over ${selectedGpa.data.probationTarget.currentHours} hours this term cannot bring the GPA below 3.71 yet.`
                        : `Passing this term's ${selectedGpa.data.probationTarget.currentHours} hours keeps the GPA below 3.71.`}</span>
                  <span className="gpa-term-chip">Advisory only. The full GPA summary is on the Transcript page.</span>
                </section>}
                <div className="advisor-student-profile-actions">{isMyStudent ? <button className="admin-primary" type="button" onClick={() => setShowGraduationPlan(true)}>Open graduation plan</button> : <span className="advisor-student-readonly">Actions are available for students assigned to you.</span>}</div>
              </section>
              {isMyStudent && <div className="advisor-student-service-sections"><ExtraHoursRequestPanel student={selectedStudent} /><SlotChangeRequestsPanel mode="staff" studentId={selectedStudent.studentId} /></div>}
            </>}
          </div>
        </aside>
      </div>;
    })()}
  </section>;
}
