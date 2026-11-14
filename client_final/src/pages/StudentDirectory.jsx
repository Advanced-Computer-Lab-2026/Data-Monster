import React, { useCallback, useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';
  import AcademicHistory from './AcademicHistory.jsx';

const emptyFilters = {
  search: '',
  studentType: '',
  advisor: '',
  major: '',
  currentSemester: '',
  academicStanding: '',
  workflowStatus: '',
  blockingStep: '',
  accountStatus: ''
};

const formatDate = (value) =>
  value ? new Date(value).toLocaleString() : 'Not available';

export default function StudentDirectory() {
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState({});
  const [students, setStudents] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [studentDetails, setStudentDetails] = useState(null);
  const [loading, setLoading] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [scheduleAudit, setScheduleAudit] = useState(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditMessage, setAuditMessage] = useState('');

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setMessage('');

    try {
      const params = Object.fromEntries(
        Object.entries(appliedFilters).filter(([, value]) => value)
      );

      const response = await studentsApi.get('/', { params });
      setStudents(response.data.students || []);
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to load students.'
      );
      setStudents([]);
    } finally {
      setLoading(false);
    }
  }, [appliedFilters]);

  useEffect(() => {
    const timer = window.setTimeout(loadStudents, 0);
    return () => window.clearTimeout(timer);
  }, [loadStudents]);

    useEffect(() => {
      if (!selectedId || selectedId === 'history') return undefined;

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      try {
        const response = await studentsApi.get(
          `/${encodeURIComponent(selectedId)}`
        );

        if (!cancelled) {
          setStudentDetails(response.data.student);
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(
            error.response?.data?.message ||
              'Unable to load student details.'
          );
        }
      } finally {
        if (!cancelled) {
          setDetailsLoading(false);
        }
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedId]);

  const selectStudent = (student) => {
    setSelectedId(student.id);
    setStudentDetails(null);
    setScheduleAudit(null);
    setAuditMessage('');
    setDetailsLoading(true);
  };

  const loadScheduleAudit = async () => {
    if (!studentDetails?.studentId) return;
    setAuditBusy(true); setAuditMessage('');
    try { const { data } = await studentsApi.get(`/${encodeURIComponent(studentDetails.studentId)}/schedule-history`); setScheduleAudit(data.history || []); }
    catch (error) { setAuditMessage(error.response?.data?.message || 'Unable to load schedule history.'); }
    finally { setAuditBusy(false); }
  };

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const submitFilters = (event) => {
    event?.preventDefault();
    const search = filters.search.trim();
    const isStudentId = /^\d[\d\s-]*$/.test(search);
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(search);
    if (search && !isStudentId && !isEmail) {
      setMessage('Search using a student ID or email address.');
      return;
    }
    setSelectedId('');
    setStudentDetails(null);
    setDetailsLoading(false);
    setMessage('');
    setAppliedFilters({ ...filters });
  };

  const clearFilters = () => {
    setFilters(emptyFilters);
    setAppliedFilters({});
    setSelectedId('');
    setStudentDetails(null);
    setDetailsLoading(false);
  };
  const activeFilterItems = Object.entries(appliedFilters).filter(([, value]) => value).map(([key, value]) => ({
    key, label: ({ search: 'Search', studentType: 'Student type', advisor: 'Advisor', major: 'Major', currentSemester: 'Semester', academicStanding: 'Standing', workflowStatus: 'Workflow', blockingStep: 'Blocking step', accountStatus: 'Account' })[key], value,
    onRemove: () => { const next = { ...appliedFilters, [key]: '' }; setFilters(next); setAppliedFilters(next); setSelectedId(''); setStudentDetails(null); }
  }));

  return (
    <section className="directory-workspace">
      <header className="directory-heading">
        <div>
          <span className="admin-eyebrow">STUDENT SERVICES</span>
          <h2>Student directory</h2>
          <p>
            Search and filter GUC students, then select a result to inspect
            their details.
          </p>
        </div>

        <span className="directory-count">
          {students.length} result{students.length === 1 ? '' : 's'}
        </span>
      </header>

      <div className="directory-filter-toolbar">
        <form className="directory-search-toolbar" onSubmit={submitFilters}>
          <label className="admin-field directory-search-field">Search by student ID or email
            <input value={filters.search} onChange={(event) => updateFilter('search', event.target.value)} placeholder="e.g. 61-2101 or student@guc.edu.eg" />
          </label>
          <button type="submit" className="admin-secondary">Search</button>
        </form>
        <FilterMenu title="Filter students" activeFilters={activeFilterItems} onClear={clearFilters} onApply={submitFilters}>
        <section className="filter-menu-section"><h3>Student details</h3>
        <label className="admin-field">
          Student type
          <select
            value={filters.studentType}
            onChange={(event) =>
              updateFilter('studentType', event.target.value)
            }
          >
            <option value="">All types</option>
            <option value="normal">Normal student</option>
            <option value="advising">Advising student</option>
          </select>
        </label>

        <label className="admin-field">
          Assigned advisor
          <input
            value={filters.advisor}
            onChange={(event) =>
              updateFilter('advisor', event.target.value)
            }
            placeholder="Name or GUC email"
          />
        </label>
        </section><section className="filter-menu-section"><h3>Academic and workflow status</h3>
        <label className="admin-field">
          Major
          <select
            value={filters.major}
            onChange={(event) =>
              updateFilter('major', event.target.value)
            }
          >
            <option value="">All majors</option>
            <option value="CS">CS</option>
            <option value="DMET">DMET</option>
          </select>
        </label>

        <label className="admin-field">
          Current semester
          <input
            type="number"
            min="1"
            max="10"
            value={filters.currentSemester}
            onChange={(event) =>
              updateFilter('currentSemester', event.target.value)
            }
            placeholder="1–10"
          />
        </label>

        <label className="admin-field">
          Academic standing
          <select
            value={filters.academicStanding}
            onChange={(event) =>
              updateFilter('academicStanding', event.target.value)
            }
          >
            <option value="">All standings</option>
            <option>Good Academic Standing</option>
            <option>Probation</option>
          </select>
        </label>

        <label className="admin-field">
          Workflow status
          <input
            value={filters.workflowStatus}
            onChange={(event) =>
              updateFilter('workflowStatus', event.target.value)
            }
            placeholder="e.g. Draft"
          />
        </label>

        <label className="admin-field">
          Blocking step
          <input
            value={filters.blockingStep}
            onChange={(event) =>
              updateFilter('blockingStep', event.target.value)
            }
            placeholder="Search blocking step"
          />
        </label>

        <label className="admin-field">
          Account status
          <select
            value={filters.accountStatus}
            onChange={(event) =>
              updateFilter('accountStatus', event.target.value)
            }
          >
            <option value="">All accounts</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        </section>
        </FilterMenu>
      </div>
      <ActiveFilterChips filters={activeFilterItems} />

      {message && (
        <div className="admin-message" role="status">
          {message}
        </div>
      )}

      <div className="directory-results-layout">
        <section
          className="admin-card directory-results"
          aria-label="Student search results"
        >
          <h3>Search results</h3>

          <div className="directory-result-list">
            {students.map((student) => (
              <button
                key={student.id}
                type="button"
                className={`directory-result ${
                  selectedId === student.id ? 'selected' : ''
                }`}
                onClick={() => selectStudent(student)}
              >
                <span className="directory-result-main">
                  <strong>{student.fullName}</strong>
                  <small>
                    {student.studentId || 'No student ID'} · {student.email}
                  </small>
                </span>

                <span className="directory-result-meta">
                  <span className="admin-tag">
                    {student.studentType === 'advising'
                      ? 'Advising'
                      : 'Normal'}
                  </span>
                  <small>
                    {student.workflowStatus || 'No workflow status'}
                  </small>
                </span>
              </button>
            ))}

            {!loading && students.length === 0 && (
              <p className="directory-empty">
                No students match these search and filter values.
              </p>
            )}

            {loading && (
              <p className="directory-empty">
                Loading student records…
              </p>
            )}
          </div>
        </section>

        <section className="admin-card directory-detail" aria-live="polite">
          {selectedId === 'history' && studentDetails && (
              <AcademicHistory
                studentId={studentDetails.id}
                onBack={() => setSelectedId('')}
              />
            )}

            {selectedId && selectedId !== 'history' && (
              <div className="directory-empty-state">
                <span className="admin-eyebrow">STUDENT DETAILS</span>
                <h3>Select a search result</h3>
                <p>The student profile will open here.</p>
              </div>
            )}

            {detailsLoading && (
              <p className="directory-empty">
                Loading student details…
              </p>
            )}

            {selectedId && selectedId !== 'history' && studentDetails && (
              <>
                <div className="admin-card-title">
                  <div>
                    <span className="admin-eyebrow">STUDENT DETAILS</span>
                    <h3>{studentDetails.fullName}</h3>
                    <p>
                      {studentDetails.studentId} · {studentDetails.email}
                    </p>
                  </div>
                </div>
                <dl className="directory-detail-grid">
                  <div><dt>Student type</dt><dd>{studentDetails.studentType === 'advising' ? 'Advising student' :
  'Normal student'}</dd></div>
                  <div><dt>Account status</dt><dd>{studentDetails.accountStatus}</dd></div>
                  <div><dt>Faculty / major</dt><dd>{studentDetails.faculty} / {studentDetails.major || 'Not recorded'}</dd></div>
                  <div><dt>Current semester</dt><dd>{studentDetails.currentSemester || 'Not recorded'}</dd></div>
                  <div><dt>Study group</dt><dd>{studentDetails.studyGroup || 'Not recorded'}</dd></div>
                  <div><dt>GPA</dt><dd>{Number.isFinite(studentDetails.gpa) ? studentDetails.gpa.toFixed(2) : 'Not recorded'}</dd></div>
                  <div><dt>Academic standing</dt><dd>{studentDetails.academicStanding || 'Not recorded'}</dd></div>
                  <div><dt>Assigned advisor</dt><dd>{studentDetails.assignedAdvisor ?
  `${studentDetails.assignedAdvisor.fullName} · ${studentDetails.assignedAdvisor.email}` : 'Not assigned'}</dd></div>
                  <div><dt>Workflow status</dt><dd>{studentDetails.workflowStatus || 'Not recorded'}</dd></div>
                  <div><dt>Blocking step</dt><dd>{studentDetails.blockingStep || 'None'}</dd></div>
                  <div><dt>Last updated</dt><dd>{formatDate(studentDetails.lastUpdateTime)}</dd></div>
                </dl>
                <div className="directory-actions" style={{ marginTop: '20px' }}>
                  <button className="admin-primary" onClick={() => setSelectedId('history')}>
                    View Academic History
                  </button>
                  {studentDetails.role === 'advisingStudent' && <button className="admin-secondary" disabled={auditBusy} onClick={loadScheduleAudit}>{auditBusy ? 'Loading…' : 'View Schedule History'}</button>}
                </div>
                {auditMessage && <div className="admin-message" role="status">{auditMessage}</div>}
                {scheduleAudit && <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Action</th><th>Version</th><th>Staff</th><th>Role</th><th>Date and time</th><th>Reopening reason</th></tr></thead><tbody>{scheduleAudit.map((entry) => <tr key={entry._id}><td>{entry.action}</td><td>{entry.scheduleVersion}</td><td>{entry.staffName}<br />{entry.staffEmail}</td><td>{entry.staffRole}</td><td>{formatDate(entry.occurredAt)}</td><td>{entry.reopeningReason || '—'}</td></tr>)}{!scheduleAudit.length && <tr><td colSpan="6">No schedule processing or reopening actions are recorded.</td></tr>}</tbody></table></div>}
              </>
            )}

          
        </section>
      </div>
    </section>
  );
}
