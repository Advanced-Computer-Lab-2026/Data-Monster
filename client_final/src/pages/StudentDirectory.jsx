import React, { useCallback, useEffect, useRef, useState } from 'react';
import { adminApi, schedulesApi, studentsApi } from '../services/api.js';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';
import AcademicHistory from './AcademicHistory.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';
import ShowMoreList from '../components/ShowMoreList.jsx';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import GpaBadge from '../components/GpaBadge.jsx';
import { useGpaOverview } from '../hooks/useGpa.js';
import { formatGpa, PROBATION_CUTOFF } from '../utils/gpa.js';

const gpaStatusOptions = [
  { value: 'flagged', label: 'At risk or probation warning', keys: ['probation', 'atRisk'] },
  { value: 'probation', label: 'Probation warning (3.71+)', keys: ['probation'] },
  { value: 'atRisk', label: 'At risk (3.50–3.70)', keys: ['atRisk'] },
  { value: 'honors', label: 'On track for honors (0.9 or better)', keys: ['honors'] }
];

const emptyFilters = {
  search: '',
  studentType: '',
  advisor: '',
  major: '',
  currentSemester: '',
  academicStanding: '',
  workflowStatus: '',
  blockingStep: '',
  accountStatus: '',
  gpaStatus: ''
};

const workflowStatusOptions = [
  'Not Started',
  'Draft',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Ready to Process',
  'Processed',
  'Schedule Assigned',
  'Swap Request Open',
  'Swap Completed',
  'Swap Withdrawn',
  'Swap Expired',
  'Deferred to Next Installment',
  'Reopened'
];

const blockingStepOptions = [
  'Submit scheduling preferences',
  'Complete course selection',
  'Student review pending',
  'Advisor or Coordinator response pending',
  'Coordinator approval pending',
  'Choose payment method',
  'Process completed schedule',
  'Awaiting an eligible swap completion',
  'None'
];

function SearchableFilterDropdown({ id, value, onChange, options: availableOptions, allLabel, placeholder }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef(null);
  const options = [
    { value: '', label: allLabel },
    ...availableOptions.map((option) => ({ value: option, label: option }))
  ];
  const visibleOptions = options.filter((option) => option.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [open]);

  const choose = (option) => {
    onChange(option.value);
    setSearch('');
    setOpen(false);
    setActiveIndex(0);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) setOpen(true);
      setActiveIndex((current) => event.key === 'ArrowDown'
        ? Math.min(current + 1, visibleOptions.length - 1)
        : Math.max(current - 1, 0));
    } else if (event.key === 'Enter' && open && visibleOptions[activeIndex]) {
      event.preventDefault();
      choose(visibleOptions[activeIndex]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setSearch('');
    }
  };

  return <div className="workflow-status-combobox" ref={rootRef}>
    <input
      id={id}
      type="text"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open}
      aria-controls={`${id}-options`}
      aria-activedescendant={open && visibleOptions[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
      value={open ? search : value}
      placeholder={placeholder}
      onFocus={() => { setSearch(''); setActiveIndex(0); setOpen(true); }}
      onChange={(event) => { setSearch(event.target.value); setActiveIndex(0); setOpen(true); }}
      onKeyDown={handleKeyDown}
    />
    {open && <div id={`${id}-options`} className="workflow-status-options" role="listbox" aria-label={allLabel}>
      {visibleOptions.length ? visibleOptions.map((option, index) => <button
        id={`${id}-option-${index}`}
        key={option.value || 'all'}
        type="button"
        role="option"
        aria-selected={value === option.value}
        className={`${value === option.value ? 'is-selected ' : ''}${activeIndex === index ? 'is-active' : ''}`.trim()}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => choose(option)}
      >{option.label}</button>) : <p>No matching workflow statuses.</p>}
    </div>}
  </div>;
}

const formatDate = (value) =>
  value ? new Date(value).toLocaleString() : 'Not available';

export default function StudentDirectory() {
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState({});
  const [students, setStudents] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [studentDetails, setStudentDetails] = useState(null);
  const [studentScheduleSummary, setStudentScheduleSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [scheduleAudit, setScheduleAudit] = useState(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditMessage, setAuditMessage] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const { requestConfirmation } = useConfirmation();
  const dialogRef = useDialogFocus(Boolean(selectedId), () => setSelectedId(''));
  const gpaOverview = useGpaOverview(true);
  const gpaFor = (student) => gpaOverview.get(String(student?.id)) || gpaOverview.get(String(student?.studentId)) || null;
  const gpaOption = gpaStatusOptions.find((option) => option.value === appliedFilters.gpaStatus);
  const visibleStudents = gpaOption
    ? students.filter((student) => gpaOption.keys.includes(gpaFor(student)?.status?.key))
      .sort((a, b) => (gpaOption.value === 'honors' ? 1 : -1) * ((gpaFor(a)?.calculated ?? 0) - (gpaFor(b)?.calculated ?? 0)))
    : students;

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setMessage('');

    try {
      const params = Object.fromEntries(
        Object.entries(appliedFilters).filter(([key, value]) => value && key !== 'gpaStatus')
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
        const [responseResult, scheduleResult] = await Promise.allSettled([
          studentsApi.get(`/${encodeURIComponent(selectedId)}`),
          schedulesApi.get(`/${encodeURIComponent(selectedId)}/schedule`)
        ]);

        if (responseResult.status === 'rejected') {
          throw responseResult.reason;
        }
        if (!cancelled) {
          setStudentDetails(responseResult.value.data.student);
          setStudentScheduleSummary(scheduleResult.status === 'fulfilled' ? scheduleResult.value.data.schedule || null : null);
        }
      } catch (error) {
        if (!cancelled) {
          setStudentScheduleSummary(null);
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
    setStudentScheduleSummary(null);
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

  const changeAccountStatus = () => {
    if (!studentDetails || statusBusy) return;

    const isActive = String(studentDetails.accountStatus || '').toLowerCase() === 'active';
    const nextIsActive = !isActive;
    const studentName = studentDetails.fullName || studentDetails.studentId || 'this student';

    requestConfirmation({
      action: nextIsActive ? 'activate' : 'remove',
      itemName: `access for ${studentName}`,
      title: `Confirm ${nextIsActive ? 'Activation' : 'Deactivation'}`,
      description: nextIsActive
        ? `Are you sure you want to activate ${studentName}'s account?`
        : `Are you sure you want to deactivate ${studentName}'s account? The account history will be kept, but the user will no longer be able to log in.`,
      confirmLabel: nextIsActive ? 'Confirm Activation' : 'Confirm Deactivation',
      successMessage: `${studentName}'s account ${nextIsActive ? 'activated' : 'deactivated'} successfully.`,
      errorMessage: `Unable to ${nextIsActive ? 'activate' : 'deactivate'} ${studentName}'s account.`,
      onConfirm: async () => {
        setStatusBusy(true);
        try {
          const { data } = await adminApi.patch(
            `/users/${encodeURIComponent(studentDetails.id)}/status`,
            { isActive: nextIsActive }
          );
          if (data.user) setStudentDetails((current) => ({ ...current, ...data.user }));
          await loadStudents();
        } finally {
          setStatusBusy(false);
        }
      }
    });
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
    setStudentScheduleSummary(null);
    setDetailsLoading(false);
    setMessage('');
    setAppliedFilters({ ...filters });
  };

  const clearFilters = () => {
    setFilters(emptyFilters);
    setAppliedFilters({});
    setSelectedId('');
    setStudentDetails(null);
    setStudentScheduleSummary(null);
    setDetailsLoading(false);
  };
  const activeFilterItems = Object.entries(appliedFilters).filter(([, value]) => value).map(([key, value]) => ({
    key, label: ({ search: 'Search', studentType: 'Student type', advisor: 'Advisor', major: 'Major', currentSemester: 'Semester', academicStanding: 'Standing', workflowStatus: 'Workflow', blockingStep: 'Blocking step', accountStatus: 'Account', gpaStatus: 'GPA status' })[key], value: key === 'gpaStatus' ? (gpaStatusOptions.find((option) => option.value === value)?.label || value) : value,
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
        <div className="directory-control-card directory-quick-search"><span className="admin-eyebrow">QUICK SEARCH</span><form className="directory-search-toolbar" onSubmit={submitFilters}>
          <label className="admin-field directory-search-field">Student ID or email
            <input value={filters.search} onChange={(event) => updateFilter('search', event.target.value)} placeholder="e.g. 61-2101 or student@guc.edu.eg" />
          </label>
          <button type="submit" className="admin-secondary">Search</button>
        </form></div>
        <div className="directory-control-card directory-filter-control"><span className="admin-eyebrow">REFINE RESULTS</span><FilterMenu title="Filter students" activeFilters={activeFilterItems} onClear={clearFilters} onApply={submitFilters}>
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
          GPA status
          <select
            value={filters.gpaStatus}
            onChange={(event) =>
              updateFilter('gpaStatus', event.target.value)
            }
          >
            <option value="">All students</option>
            {gpaStatusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>

        <div className="admin-field">
          <label htmlFor="student-workflow-status-filter">Workflow status</label>
          <SearchableFilterDropdown id="student-workflow-status-filter" value={filters.workflowStatus} onChange={(value) => updateFilter('workflowStatus', value)} options={workflowStatusOptions} allLabel="All workflow statuses" placeholder="All workflow statuses" />
        </div>

        <div className="admin-field">
          <label htmlFor="student-blocking-step-filter">Blocking step</label>
          <SearchableFilterDropdown id="student-blocking-step-filter" value={filters.blockingStep} onChange={(value) => updateFilter('blockingStep', value)} options={blockingStepOptions} allLabel="All blocking steps" placeholder="All blocking steps" />
        </div>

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
        </FilterMenu></div>
      </div>
      <ActiveFilterChips filters={activeFilterItems} />

      {message && (
        <div className="admin-message" role="alert">
          {message}{!loading && <button type="button" className="admin-secondary" onClick={loadStudents}>Retry</button>}
        </div>
      )}

      <div className="directory-results-layout directory-results-wide">
        <section
          className="admin-card directory-results"
          aria-label="Student search results"
        >
          <div className="directory-results-heading"><div><span className="admin-eyebrow">STUDENT RECORDS</span><h3>Search results</h3></div><span className="directory-count">{loading ? 'Updating…' : `${visibleStudents.length} result${visibleStudents.length === 1 ? '' : 's'}${gpaOption ? (gpaOption.value === 'honors' ? ' · best first' : ' · worst first') : ''}`}</span></div>

          <div className="directory-result-list">
          <ShowMoreList items={visibleStudents} className="directory-result-list-items" label="students" renderItem={(student) => (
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
                  <span className="directory-result-identifiers"><span><small>STUDENT ID</small><b>{student.studentId || 'No student ID'}</b></span><span><small>EMAIL</small><b>{student.email || 'No email recorded'}</b></span></span>
                </span>

                <span className="directory-result-meta">
                  <span className="admin-tag">
                    {student.studentType === 'advising'
                      ? 'Advising'
                      : 'Normal'}
                  </span>
                  <span className={`directory-status-pill ${String(student.accountStatus || '').toLowerCase() === 'active' ? 'is-active' : ''}`}><span aria-hidden="true">{String(student.accountStatus || '').toLowerCase() === 'active' ? '●' : '○'}</span>{student.accountStatus || 'Status unavailable'}</span>
                  <small>{student.workflowStatus || 'No workflow status'}</small>
                  <GpaBadge status={gpaFor(student)?.status} gpa={gpaFor(student)?.calculated} />
                </span>
              </button>
            )} />

            {!loading && !message && visibleStudents.length === 0 && <div className="directory-empty-state"><span className="directory-empty-icon" aria-hidden="true">⌕</span><strong>{Object.values(appliedFilters).some(Boolean) ? 'No matching students' : 'No student records yet'}</strong><p>{Object.values(appliedFilters).some(Boolean) ? 'Try a different ID, email, or filter combination.' : 'Student records will appear here when available.'}</p></div>}

            {loading && <div className="directory-loading-state" role="status"><span className="directory-loading-spinner" aria-hidden="true" /><span><strong>Loading student records</strong><small>Updating results with your search and filters…</small></span></div>}
          </div>
        </section>

      </div>
      {selectedId && <div className="directory-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedId(''); }}>
        <section ref={dialogRef} tabIndex={-1} className="admin-card directory-modal" role="dialog" aria-modal="true" aria-labelledby="directory-modal-title">
          <header className="directory-modal-heading"><div><span className="admin-eyebrow">{selectedId === 'history' ? 'ACADEMIC HISTORY' : 'STUDENT DETAILS'}</span><h3 id="directory-modal-title">{selectedId === 'history' ? 'Academic history' : studentDetails?.fullName || 'Student details'}</h3>{selectedId !== 'history' && studentDetails && <p>{studentDetails.studentId} · {studentDetails.email}</p>}</div><button type="button" className="slot-change-modal-close" aria-label="Close student details" onClick={() => setSelectedId('')}>×</button></header>
          {detailsLoading && <div className="directory-loading-state" role="status"><span className="directory-loading-spinner" aria-hidden="true" /><span><strong>Loading student details</strong><small>Please wait…</small></span></div>}
          {!detailsLoading && selectedId !== 'history' && !studentDetails && <div className="directory-empty-state"><strong>Student details are unavailable</strong><p>Close this window and select the student again.</p></div>}
          {selectedId === 'history' && studentDetails && <AcademicHistory studentId={studentDetails.id} onBack={() => setSelectedId(studentDetails.id)} />}
          {selectedId !== 'history' && studentDetails && <>
            <dl className="directory-detail-grid">
              <div><dt>Student type</dt><dd>{studentDetails.studentType === 'advisingStudent' || studentDetails.studentType === 'advising' ? 'Advising student' : 'Normal student'}</dd></div>
              <div><dt>Account status</dt><dd><span className={`directory-status-pill ${String(studentDetails.accountStatus || '').toLowerCase() === 'active' ? 'is-active' : ''}`}><span aria-hidden="true">{String(studentDetails.accountStatus || '').toLowerCase() === 'active' ? '●' : '○'}</span>{studentDetails.accountStatus || 'Status unavailable'}</span></dd></div>
              <div><dt>Faculty / major</dt><dd>{studentDetails.faculty} / {studentDetails.major || 'Not recorded'}</dd></div>
              <div><dt>Current semester</dt><dd>{studentDetails.currentSemester || 'Not recorded'}</dd></div>
              <div><dt>Study group</dt><dd>{studentDetails.studyGroup || 'Not recorded'}</dd></div>
              <div><dt>GPA (recorded)</dt><dd>{Number.isFinite(studentDetails.gpa) ? studentDetails.gpa.toFixed(2) : 'Not recorded'}</dd></div>
              {gpaFor(studentDetails) && <div className="gpa-calculated-box"><dt>Calculated GPA</dt><dd>{formatGpa(gpaFor(studentDetails).calculated)} · {gpaFor(studentDetails).status?.label}{gpaFor(studentDetails).status?.key === 'atRisk' ? `, ${formatGpa(PROBATION_CUTOFF - gpaFor(studentDetails).calculated)} from probation` : ''}</dd></div>}
              <div><dt>Academic standing</dt><dd>{studentDetails.academicStanding || 'Not recorded'}</dd></div>
              <div><dt>Assigned advisor</dt><dd>{studentDetails.assignedAdvisor ? `${studentDetails.assignedAdvisor.fullName} · ${studentDetails.assignedAdvisor.email}` : 'Not assigned'}</dd></div>
              <div><dt>Workflow status</dt><dd>{studentDetails.workflowStatus || 'Not recorded'}</dd></div>
              <div><dt>Blocking step</dt><dd>{studentDetails.blockingStep || 'None'}</dd></div>
              <div><dt>Last updated</dt><dd>{formatDate(studentDetails.lastUpdateTime)}</dd></div>
            </dl>
            <section className="req59-summary directory-req59-summary" aria-labelledby="directory-req59-heading">
              <div className="req59-summary-heading"><div><h4 id="directory-req59-heading">Advising overview</h4></div><span className="req59-readonly-label">Read-only</span></div>
              <dl className="req59-summary-grid">
                <div><dt>Advising reason</dt><dd>{studentDetails.studentType === 'advisingStudent' ? 'Not available in the administrator details response' : 'Not applicable'}</dd></div>
                <div><dt>Credit-hour allowance</dt><dd>Not available in the administrator details response</dd></div>
                <div><dt>Schedule status</dt><dd>{studentScheduleSummary?.status || studentDetails.workflowStatus || 'Not recorded'}</dd></div>
                <div><dt>Bachelor-project eligibility</dt><dd><span className="req59-status is-unavailable"><span aria-hidden="true">—</span>Not available for administrators</span></dd></div>
              </dl>
              {studentDetails.studentType === 'advisingStudent' && <p className="req59-data-note">The existing administrator endpoints do not expose the advising reason, calculated allowance, or bachelor-project eligibility. The coordinator Draft &amp; Review view shows these values from the existing advising-options endpoint.</p>}
            </section>
            <div className="directory-actions directory-modal-actions"><button type="button" className="admin-primary" onClick={() => setSelectedId('history')}>View Academic History</button><button type="button" className="admin-secondary" disabled={statusBusy || !studentDetails.id} onClick={changeAccountStatus}>{statusBusy ? 'Updating status…' : String(studentDetails.accountStatus || '').toLowerCase() === 'active' ? 'Deactivate account' : 'Activate account'}</button>{studentDetails.role === 'advisingStudent' && <button type="button" className="admin-secondary" disabled={auditBusy} onClick={loadScheduleAudit}>{auditBusy ? 'Loading…' : 'View Schedule History'}</button>}</div>
            {auditMessage && <div className="admin-message" role="status">{auditMessage}</div>}
            {scheduleAudit && <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Action</th><th>Version</th><th>Staff</th><th>Role</th><th>Date and time</th><th>Reopening reason</th></tr></thead><tbody>{scheduleAudit.map((entry) => <tr key={entry._id}><td>{entry.action}</td><td>{entry.scheduleVersion}</td><td>{entry.staffName}<br />{entry.staffEmail}</td><td>{entry.staffRole}</td><td>{formatDate(entry.occurredAt)}</td><td>{entry.reopeningReason || '—'}</td></tr>)}{!scheduleAudit.length && <tr><td colSpan="6">No schedule processing or reopening actions are recorded.</td></tr>}</tbody></table></div>}
          </>}
        </section>
      </div>}
    </section>
  );
}
