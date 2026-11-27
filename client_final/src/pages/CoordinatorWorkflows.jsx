import React, { useCallback, useEffect, useRef, useState } from 'react';
import { coordinatorApi } from '../services/api.js';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';
import AsyncState from '../components/AsyncState.jsx';

// A plain text box (written with createElement so this file can be shared as text in chat).
const TextInput = (props) => React.createElement('input', props);

const labels = { graduationPlan: 'Graduation plan', exitExam: 'Exit exam', mandatoryCourseRemoval: 'Mandatory-course removal', extraHours: 'Extra hours', financialReversal: 'Financial reversal', deferredCharge: 'Deferred charge', slotChange: 'Slot change' };
const date = (value) => value ? new Date(value).toLocaleString() : '—';
const requestStudentName = (value) => String(value || 'Student').replace(/\s+Requirement Workflow Fixture$/, '');
const requestStatusLabel = (status = '') => ({ requiresAction: 'Requires action', approved: 'Approved', rejected: 'Rejected', settled: 'Settled', completed: 'Completed', withdrawn: 'Withdrawn' }[status] || status || 'Status unavailable');
const requestStatusBadge = (status = '') => <span className={`workflow-request-status status-${String(status).replace(/[^a-z]/gi, '').toLowerCase()}`}>{requestStatusLabel(status)}</span>;
const workflowStateLabels = { draft: 'Draft', review: 'Awaiting student review', processing: 'Processed', 'change-request': 'Slot change pending', approval: 'Request decided', settlement: 'Settlement activity' };
const scheduleStatusLabels = { draft: 'Draft', readyForStudentReview: 'Awaiting student review', processed: 'Processed' };

const workflowShortcuts = [
  ['workflow-advising', 'Advising Student Workflow', 'Review advising schedules and workflow progress.', 'advising'],
  ['workflow-swaps', 'Normal-student group swaps', 'Review open and completed student group swaps.', 'swaps'],
  ['workflow-requests', 'Requests', 'Review mandatory-course removal and other requests.', 'requests'],
  ['workflow-extra-hours', 'Extra Hours Requests', 'Review eligibility, decisions, and settlements.', 'hours'],
  ['workflow-exit-exams', 'Exit Exam Requests', 'Review exit-exam decisions and responses.', 'exams'],
  ['workflow-graduation-plans', 'Submitted Graduation Plans', 'Find and review submitted graduation plans.', 'plans']
];

export default function CoordinatorWorkflows({ section = 'overview', onNavigate }) {
  const [dashboard, setDashboard] = useState({ normalStudentSwaps: [], advisingWorkflow: [] });
  const [requests, setRequests] = useState([]);
  const [removalRequests, setRemovalRequests] = useState([]);
  const [removalAdvisors, setRemovalAdvisors] = useState([]);
  const [removalFilters, setRemovalFilters] = useState({ search: '', advisor: '', status: '', date: '' });
  const [draftRemovalFilters, setDraftRemovalFilters] = useState({ search: '', advisor: '', status: '', date: '' });
  const [removalMessage, setRemovalMessage] = useState('');
  const [removalLoading, setRemovalLoading] = useState(true);
  const [selectedRemovalId, setSelectedRemovalId] = useState('');
  const [message, setMessage] = useState('');
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardLoadError, setDashboardLoadError] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [removalDecision, setRemovalDecision] = useState(null);
  const [removalResponseNote, setRemovalResponseNote] = useState('');
  const removalRequestSequence = useRef(0);
  const load = useCallback(async () => {
    setDashboardLoading(true);
    try {
      const [workflowResult, requestResult] = await Promise.all([coordinatorApi.get('/workflow-dashboard'), coordinatorApi.get('/action-requests')]);
      setDashboard(workflowResult.data); setRequests(requestResult.data.requests || []); setMessage(''); setDashboardLoadError(false);
    } catch (error) {
      setDashboardLoadError(true);
      setMessage(error.response?.data?.message || 'Unable to load workflow dashboard.');
    } finally {
      setDashboardLoading(false);
    }
  }, []);
  const loadRemovalRequests = useCallback(async () => {
    const sequence = ++removalRequestSequence.current;
    setRemovalLoading(true);
    try {
      const params = Object.fromEntries(Object.entries(removalFilters).filter(([, value]) => value));
      const { data } = await coordinatorApi.get('/mandatory-course-removals', { params });
      if (sequence !== removalRequestSequence.current) return;
      setRemovalRequests(data.requests || []);
      setSelectedRemovalId((current) => current && data.requests?.some((request) => request._id === current) ? current : '');
      setRemovalAdvisors(data.advisors || []);
      setRemovalMessage('');
    } catch (error) {
      if (sequence !== removalRequestSequence.current) return;
      setRemovalRequests([]);
      setSelectedRemovalId('');
      setRemovalMessage(error.response?.data?.message || 'Unable to retrieve mandatory-course removal requests.');
    } finally {
      if (sequence === removalRequestSequence.current) setRemovalLoading(false);
    }
  }, [removalFilters]);
  useEffect(() => {
    load();
    const timer = window.setInterval(() => { load(); loadRemovalRequests(); }, 15000);
    return () => window.clearInterval(timer);
  }, [load, loadRemovalRequests]);
  useEffect(() => {
    const delay = removalFilters.search.trim() ? 250 : 0;
    const timer = window.setTimeout(loadRemovalRequests, delay);
    return () => window.clearTimeout(timer);
  }, [loadRemovalRequests, removalFilters.search]);
  const decide = async (requestId, decision, note = '') => {
    setBusyId(requestId);
    try {
      const { data } = await coordinatorApi.patch(`/action-requests/${requestId}/decision`, { decision, note });
      if (data.request) setRequests((current) => current.map((request) => request._id === data.request._id ? { ...request, ...data.request } : request));
      setRemovalDecision(null); setRemovalResponseNote('');
      await Promise.all([load(), loadRemovalRequests()]);
      setMessage(data.message || `Request ${decision}.`);
    }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to save decision.'); }
    finally { setBusyId(''); }
  };
  const clearRemovalFilters = () => {
    const empty = { search: '', advisor: '', status: '', date: '' };
    setDraftRemovalFilters(empty); setRemovalFilters(empty);
  };
  const updateRemovalFilter = (key, value) => setDraftRemovalFilters((current) => ({ ...current, [key]: value }));
  const activeRemovalFilters = [
    ['search', 'Search', removalFilters.search],
    ['advisor', 'Advisor', removalAdvisors.find((item) => item.email === removalFilters.advisor)?.name],
    ['status', 'Status', removalFilters.status], ['date', 'Submission date', removalFilters.date]
  ].filter(([, , value]) => value).map(([key, label, value]) => ({ key, label, value, onRemove: () => { const next = { ...removalFilters, [key]: '' }; setRemovalFilters(next); setDraftRemovalFilters(next); } }));
  // Req 87: extra-hours requests are decided in their own section (they need a response note and eligibility checks).
  // Graduation-plan decisions have their own page and require the plan-specific response flow.
  const otherRequests = requests.filter((request) => !['mandatoryCourseRemoval', 'extraHours', 'exitExam', 'graduationPlan'].includes(request.type));
  const selectedRemoval = removalRequests.find((request) => request._id === selectedRemovalId);
  const removalDetailsDialogRef = useDialogFocus(Boolean(selectedRemoval), () => setSelectedRemovalId(''));
  const removalDecisionDialogRef = useDialogFocus(Boolean(removalDecision), () => { setRemovalDecision(null); setRemovalResponseNote(''); });
  const advisingStudents = dashboard.advisingWorkflow || [];
  const openSwaps = (dashboard.normalStudentSwaps || []).filter((swap) => swap.status === 'Open').length;
  const drafts = advisingStudents.filter((item) => item.schedule?.status === 'draft').length;
  const pendingRequests = requests.filter((request) => request.status === 'requiresAction').length;

  const sectionHeadings = { overview: ['Workflow dashboard', 'Track schedule progress, group swaps, and requests that need a decision.'], advising: ['Advising Student Workflow', 'Review advising students’ schedules, workflow states, and outstanding requests.'], swaps: ['Normal-student group swaps', 'Review open and completed swaps submitted by normal students.'], removals: ['Mandatory-course Removal Requests', 'Review and decide Advisor requests to remove mandatory courses.'], requests: ['Requests', 'Review other coordinator requests and record decisions.'] };
  const [heading, description] = sectionHeadings[section] || sectionHeadings.overview;

  return <section className="admin-workspace workflow-dashboard">
    <div className="admin-heading"><div><span className="admin-eyebrow">COORDINATOR WORKSPACE</span><h2>{heading}</h2><p>{description}</p></div>{section === 'overview' && <span className="workflow-live-status" role="status">Updates automatically</span>}</div>
    {message && <div className="admin-message" role="status">{message}{!dashboardLoading && <button type="button" className="admin-secondary" onClick={load}>Retry</button>}</div>}
    {['overview', 'swaps', 'advising', 'requests'].includes(section) && <AsyncState loading={dashboardLoading} error={dashboardLoadError ? (message || 'Unable to load workflow information.') : ''} onRetry={load} />}
    {!dashboardLoading && !dashboardLoadError && (section === 'overview' || section === 'swaps') && <>
    <div className="workflow-summary" aria-label="Workflow summary" hidden={section !== 'overview'}>
      <article className="admin-card"><span>Advising students</span><strong>{advisingStudents.length}</strong><small>Students tracked in advising workflows</small></article>
      <article className="admin-card"><span>Draft schedules</span><strong>{drafts}</strong><small>Schedules still being prepared</small></article>
      <article className="admin-card"><span>Open group swaps</span><strong>{openSwaps}</strong><small>Normal-student swaps awaiting completion</small></article>
      <article className="admin-card"><span>Requests to review</span><strong>{pendingRequests}</strong><small>Requests awaiting a coordinator decision</small></article>
    </div>
    <section className="staff-dashboard-shortcuts workflow-dashboard-shortcuts" aria-labelledby="workflow-shortcuts-heading" hidden={section !== 'overview'}>
      <div className="staff-section-heading"><div><span className="admin-eyebrow">WORKSPACE</span><h2 id="workflow-shortcuts-heading">Open a workflow</h2></div></div>
      <div className="staff-shortcut-grid">{workflowShortcuts.map(([page, title, description, icon]) => <button type="button" className="staff-shortcut-card" key={page} onClick={() => onNavigate?.(page)}><span className="staff-shortcut-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{icon === 'advising' ? <><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M17 8h4M17 12h4M17 16h4"/></> : icon === 'requests' ? <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/></> : icon === 'hours' ? <><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M12 12v6M9 15h6"/></> : icon === 'exams' ? <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5"/><path d="m15 17 2 2 4-4"/></> : icon === 'swaps' ? <><path d="M4 7h15l-3-3M20 17H5l3 3"/><path d="M8 12h8"/></> : <><path d="m2 9 10-5 10 5-10 5L2 9Z"/><path d="M6 11v5c3 3 9 3 12 0v-5M22 9v6"/></>}</svg></span><span className="staff-shortcut-copy"><strong>{title}</strong><small>{description}</small></span><span className="staff-shortcut-arrow" aria-hidden="true">→</span></button>)}</div>
    </section>
    <div className="admin-card workflow-section" hidden={section !== 'swaps'}><div className="workflow-section-heading"><div><h3>Normal-student group swaps</h3><p>Open and completed swaps submitted by normal students.</p></div><span>{dashboard.normalStudentSwaps.length} total</span></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Current group</th><th>Requested groups</th><th>Completed by</th><th>Term</th><th>Status</th></tr></thead><tbody>
      {dashboard.normalStudentSwaps.map((swap) => <tr key={swap._id}><td>{swap.requester?.fullName} · {swap.requester?.studentId}</td><td>{swap.currentGroup}</td><td>{swap.desiredGroups.join(', ')}</td><td>{swap.completedBy?.fullName || '—'}</td><td>{swap.term?.name || '—'}</td><td>{swap.status}</td></tr>)}
        {!dashboard.normalStudentSwaps.length && <tr><td colSpan="6">{dashboardLoading ? 'Loading schedule swaps…' : 'No open or completed swaps.'}</td></tr>}
    </tbody></table></div></div>
    </>}
    {!dashboardLoading && !dashboardLoadError && section === 'advising' && <div className="admin-card workflow-section workflow-advising-section"><div className="workflow-section-heading"><div><h3>Advising-student workflow</h3><p>Review each student's latest schedule and outstanding requests.</p></div><span>{advisingStudents.length} students</span></div><div className="admin-table-wrap"><table className="admin-table workflow-advising-table"><thead><tr><th>Student</th><th>Schedule</th><th>Version</th><th>Workflow status</th><th>Requests</th><th>Last updated</th></tr></thead><tbody>
      {advisingStudents.map((item) => <tr key={item.student.id}>
        <td><span className="workflow-student-cell"><strong>{item.student.fullName}</strong><span>{item.student.studentId || 'ID unavailable'}</span>{item.student.email && <small>{item.student.email}</small>}</span></td>
        <td><span className={`workflow-badge ${item.schedule?.status ? `is-${item.schedule.status.toLowerCase()}` : 'is-empty'}`}>{scheduleStatusLabels[item.schedule?.status] || 'No schedule'}</span></td>
        <td><span className="workflow-version">{item.schedule?.version || '—'}</span></td>
        <td><span className="workflow-badge-list">{item.states.length ? item.states.map((state) => <span key={state} className={`workflow-badge workflow-state-${state}`}>{workflowStateLabels[state] || state}</span>) : <span className="workflow-muted">No workflow activity</span>}</span></td>
        <td><span className="workflow-request-count">{item.requests.length}</span></td>
        <td>{date(item.schedule?.updatedAt)}</td>
      </tr>)}
      {!advisingStudents.length && <tr><td colSpan="6" className="workflow-table-empty">{dashboardLoading ? 'Loading advising schedules…' : 'No advising students.'}</td></tr>}
    </tbody></table></div></div>}
    {section === 'removals' && <>
    <div className="admin-card mandatory-removal-requests-card">
      <h3>Mandatory-course removal requests</h3>
      <div className="filter-menu-toolbar">
        <label className="inline-request-search admin-field"><span className="sr-only">Search mandatory-course removal requests</span><TextInput type="search" aria-label="Search mandatory-course removal requests" value={draftRemovalFilters.search} maxLength={100} onChange={(event) => { const value = event.target.value; updateRemovalFilter('search', value); setRemovalFilters((current) => ({ ...current, search: value })); }} placeholder="Search by student ID, course code, advisor, or email" /></label>
        <FilterMenu title="Filter mandatory-course requests" activeFilters={activeRemovalFilters} onClear={clearRemovalFilters} onApply={() => setRemovalFilters({ ...draftRemovalFilters })}>
        <section className="filter-menu-section"><h3>Request</h3><label className="admin-field">Status<select value={draftRemovalFilters.status} onChange={(event) => updateRemovalFilter('status', event.target.value)}><option value="">All statuses</option><option value="requiresAction">Requires action</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="settled">Settled</option><option value="completed">Completed</option><option value="withdrawn">Withdrawn</option></select></label></section>
        <section className="filter-menu-section"><h3>Advisor and date</h3><label className="admin-field">Advisor<select value={draftRemovalFilters.advisor} onChange={(event) => updateRemovalFilter('advisor', event.target.value)}><option value="">All advisors</option>{removalAdvisors.map((advisor) => <option key={advisor.email} value={advisor.email}>{advisor.name} · {advisor.email}</option>)}</select></label><label className="admin-field">Submission date<TextInput type="date" value={draftRemovalFilters.date} onChange={(event) => updateRemovalFilter('date', event.target.value)} /></label></section>
      </FilterMenu><span className="slot-change-result-count">{removalLoading ? 'Updating…' : `${removalRequests.length} requests`}</span></div>
      <ActiveFilterChips filters={activeRemovalFilters} />
      {removalMessage && <div className="admin-message" role="alert">{removalMessage}</div>}
      <div className="admin-table-wrap workflow-request-table-wrap"><table className="admin-table workflow-requests-table"><thead><tr><th>Submitted</th><th>Student</th><th>Course</th><th>Advisor</th><th>Reason</th><th>Status</th><th>Decision</th><th>Details</th></tr></thead><tbody>
        {removalRequests.map((request) => <tr key={request._id}><td data-label="Submitted" className="workflow-request-date">{date(request.createdAt)}</td><td data-label="Student"><span className="workflow-request-person"><strong>{request.student?.fullName || 'Student'}</strong><small>{request.studentId || request.student?.studentId || 'ID unavailable'}</small></span></td><td data-label="Course"><span className="workflow-request-course"><strong>{request.mandatoryCourseRemoval?.courseCode || request.mandatoryCourseRemoval?.course?.code || 'Course unavailable'}</strong><small>{request.mandatoryCourseRemoval?.course?.name || 'Name unavailable'}</small></span></td><td data-label="Advisor"><span className="workflow-request-person"><strong>{request.requestedBy?.name || 'Advisor unavailable'}</strong><small>{request.requestedBy?.email || '—'}</small></span></td><td data-label="Reason">{request.details || '—'}</td><td data-label="Status">{requestStatusBadge(request.status)}</td><td data-label="Decision">{request.status === 'requiresAction' ? <span className="workflow-request-actions"><button className="admin-primary" disabled={busyId === request._id} onClick={() => { setRemovalDecision({ requestId: request._id, decision: 'approved' }); setRemovalResponseNote(''); }}>Approve</button><button className="admin-danger" disabled={busyId === request._id} onClick={() => { setRemovalDecision({ requestId: request._id, decision: 'rejected' }); setRemovalResponseNote(''); }}>Reject</button></span> : <span className="workflow-request-decision">{request.decidedByName || 'System'}<small>{date(request.decidedAt)}</small></span>}</td><td data-label="Details"><button type="button" className="admin-secondary workflow-details-button" aria-expanded={selectedRemovalId === request._id} onClick={() => setSelectedRemovalId((current) => current === request._id ? '' : request._id)}>{selectedRemovalId === request._id ? 'Hide details' : 'View details'}</button></td></tr>)}
        {!removalRequests.length && !removalMessage && <tr><td colSpan="8">No mandatory-course removal requests match these filters.</td></tr>}
      </tbody></table></div>
      {selectedRemoval && <div className="workflow-request-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedRemovalId(''); }}>
        <section ref={removalDetailsDialogRef} tabIndex={-1} className="admin-card workflow-request-modal" role="dialog" aria-modal="true" aria-labelledby="removal-request-details-title">
        <div className="admin-card-title"><div><span className="admin-eyebrow">REQUEST DETAILS</span><h3 id="removal-request-details-title">Mandatory-course removal</h3><p>Submitted {date(selectedRemoval.createdAt)}</p></div><button type="button" className="slot-change-modal-close" aria-label="Close request details" onClick={() => setSelectedRemovalId('')}>×</button></div>
        <dl className="request-detail-grid">
          <div><dt>Student</dt><dd>{selectedRemoval.student?.fullName || 'Student'} · {selectedRemoval.studentId || selectedRemoval.student?.studentId || 'ID unavailable'}</dd></div>
          <div><dt>Course</dt><dd>{selectedRemoval.mandatoryCourseRemoval?.courseCode || selectedRemoval.mandatoryCourseRemoval?.course?.code || 'Course unavailable'} · {selectedRemoval.mandatoryCourseRemoval?.course?.name || 'Name unavailable'}</dd></div>
          <div><dt>Advisor</dt><dd>{selectedRemoval.requestedBy?.name || 'Advisor unavailable'} · {selectedRemoval.requestedBy?.email || 'Email unavailable'}</dd></div>
          <div><dt>Request status</dt><dd>{requestStatusBadge(selectedRemoval.status)}</dd></div>
          <div><dt>Reason type</dt><dd>{selectedRemoval.mandatoryCourseRemoval?.reasonType || 'Not recorded'}</dd></div>
          <div><dt>Submitted</dt><dd>{date(selectedRemoval.createdAt)}</dd></div>
          <div className="request-detail-wide"><dt>Advisor explanation</dt><dd>{selectedRemoval.details || 'No explanation provided.'}</dd></div>
          {selectedRemoval.decidedAt && <div><dt>Decision recorded</dt><dd>{selectedRemoval.decidedByName || 'System'} · {date(selectedRemoval.decidedAt)}</dd></div>}
        </dl>
        </section>
      </div>}
      {removalDecision && <div className="workflow-request-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busyId) { setRemovalDecision(null); setRemovalResponseNote(''); } }}>
        <section ref={removalDecisionDialogRef} tabIndex={-1} className="admin-card workflow-request-modal workflow-decision-modal" role="dialog" aria-modal="true" aria-labelledby="removal-decision-title" aria-describedby="removal-decision-description">
          <div className="admin-card-title"><div><span className="admin-eyebrow">REQUEST DECISION</span><h3 id="removal-decision-title">{removalDecision.decision === 'approved' ? 'Approve request?' : 'Reject request?'}</h3><p id="removal-decision-description">{removalRequests.find((request) => request._id === removalDecision.requestId)?.student?.fullName || 'This student'} · {removalRequests.find((request) => request._id === removalDecision.requestId)?.mandatoryCourseRemoval?.courseCode || 'Mandatory-course removal'}</p></div><button type="button" className="slot-change-modal-close" aria-label="Close decision dialog" disabled={Boolean(busyId)} onClick={() => { setRemovalDecision(null); setRemovalResponseNote(''); }}>×</button></div>
          <label className="admin-field">Response note <span className="field-optional">Optional</span><textarea rows={4} maxLength={1000} value={removalResponseNote} onChange={(event) => setRemovalResponseNote(event.target.value)} placeholder="Add a response for the student" /></label>
          <div className="workflow-decision-actions"><button type="button" className="admin-secondary" disabled={Boolean(busyId)} onClick={() => { setRemovalDecision(null); setRemovalResponseNote(''); }}>Cancel</button><button type="button" className={removalDecision.decision === 'approved' ? 'admin-primary' : 'admin-danger'} disabled={Boolean(busyId)} onClick={() => decide(removalDecision.requestId, removalDecision.decision, removalResponseNote)}>{busyId ? 'Saving…' : `Confirm ${removalDecision.decision}`}</button></div>
        </section>
      </div>}
    </div>
    </>}
    {!dashboardLoading && !dashboardLoadError && section === 'requests' && <div className="admin-card workflow-other-requests"><div><h3>Requests</h3><p className="admin-help">Graduation plan decisions are handled on the Submitted Graduation Plans page.</p></div><div className="admin-table-wrap workflow-request-table-wrap"><table className="admin-table workflow-requests-table workflow-other-requests-table"><thead><tr><th>Submitted</th><th>Student</th><th>Request</th><th>Details</th><th>Status</th><th>Decision</th></tr></thead><tbody>
      {otherRequests.map((request) => <tr key={request._id}><td data-label="Submitted" className="workflow-request-date">{date(request.createdAt)}</td><td data-label="Student"><span className="workflow-request-person"><strong>{requestStudentName(request.student?.fullName)}</strong><small>{request.student?.studentId || 'ID unavailable'}</small></span></td><td data-label="Request"><strong className="workflow-request-type">{labels[request.type] || request.type}</strong></td><td data-label="Details">{request.details || request.relatedId || '—'}</td><td data-label="Status">{requestStatusBadge(request.status)}</td><td data-label="Decision">{request.status === 'requiresAction' ? <span className="workflow-request-actions"><button type="button" className="admin-primary" disabled={busyId === request._id} onClick={() => decide(request._id, 'approved')}>{busyId === request._id ? 'Saving…' : 'Approve'}</button><button type="button" className="admin-danger" disabled={busyId === request._id} onClick={() => decide(request._id, 'rejected')}>{busyId === request._id ? 'Saving…' : 'Reject'}</button></span> : <span className="workflow-request-decision">{request.decidedByName || 'System'}<small>{date(request.decidedAt)}</small></span>}</td></tr>)}
      {!otherRequests.length && !message && <tr><td colSpan="6">No other requests yet.</td></tr>}
    </tbody></table></div><p className="admin-help">Workflow states are derived from saved schedules, request decisions, and wallet transactions. Advisors cannot edit coordinator request status.</p></div>}
  </section>;
}
