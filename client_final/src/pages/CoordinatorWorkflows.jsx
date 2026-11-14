import React, { useCallback, useEffect, useRef, useState } from 'react';
import { coordinatorApi } from '../services/api.js';
import ExtraHoursRequests from './ExtraHoursRequests.jsx';
import ExitExamRequests from './ExitExamRequests.jsx';
import GraduationPlansList from './GraduationPlansList.jsx';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';

// A plain text box (written with createElement so this file can be shared as text in chat).
const TextInput = (props) => React.createElement('input', props);

const labels = { graduationPlan: 'Graduation plan', exitExam: 'Exit exam', mandatoryCourseRemoval: 'Mandatory-course removal', extraHours: 'Extra hours', financialReversal: 'Financial reversal', deferredCharge: 'Deferred charge', slotChange: 'Slot change' };
const date = (value) => value ? new Date(value).toLocaleString() : '—';

export default function CoordinatorWorkflows() {
  const [dashboard, setDashboard] = useState({ normalStudentSwaps: [], advisingWorkflow: [] });
  const [requests, setRequests] = useState([]);
  const [removalRequests, setRemovalRequests] = useState([]);
  const [removalAdvisors, setRemovalAdvisors] = useState([]);
  const [removalFilters, setRemovalFilters] = useState({ search: '', advisor: '', status: '', date: '' });
  const [draftRemovalFilters, setDraftRemovalFilters] = useState({ search: '', advisor: '', status: '', date: '' });
  const [removalMessage, setRemovalMessage] = useState('');
  const [removalLoading, setRemovalLoading] = useState(false);
  const [selectedRemovalId, setSelectedRemovalId] = useState('');
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState('');
  const [removalDecision, setRemovalDecision] = useState(null);
  const [removalResponseNote, setRemovalResponseNote] = useState('');
  const removalRequestSequence = useRef(0);
  const load = useCallback(async () => {
    try {
      const [workflowResult, requestResult] = await Promise.all([coordinatorApi.get('/workflow-dashboard'), coordinatorApi.get('/action-requests')]);
      setDashboard(workflowResult.data); setRequests(requestResult.data.requests || []); setMessage('');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load workflow dashboard.');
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
      await coordinatorApi.patch(`/action-requests/${requestId}/decision`, { decision, note });
      setRemovalDecision(null); setRemovalResponseNote('');
      await Promise.all([load(), loadRemovalRequests()]);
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
  const otherRequests = requests.filter((request) => !['mandatoryCourseRemoval', 'extraHours', 'exitExam'].includes(request.type));
  const selectedRemoval = removalRequests.find((request) => request._id === selectedRemovalId);
  const advisingStudents = dashboard.advisingWorkflow || [];
  const openSwaps = (dashboard.normalStudentSwaps || []).filter((swap) => swap.status === 'Open').length;
  const drafts = advisingStudents.filter((item) => item.schedule?.status === 'draft').length;
  const pendingRequests = requests.filter((request) => request.status === 'requiresAction').length;

  return <section className="admin-workspace workflow-dashboard">
    <div className="admin-heading"><div><span className="admin-eyebrow">COORDINATOR WORKSPACE</span><h2>Workflow dashboard</h2><p>Track schedule progress, group swaps, and requests that need a decision.</p></div><span className="workflow-live-status" role="status">Updates automatically</span></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="workflow-summary" aria-label="Workflow summary">
      <article className="admin-card"><span>Advising students</span><strong>{advisingStudents.length}</strong><small>Students tracked in advising workflows</small></article>
      <article className="admin-card"><span>Draft schedules</span><strong>{drafts}</strong><small>Schedules still being prepared</small></article>
      <article className="admin-card"><span>Open group swaps</span><strong>{openSwaps}</strong><small>Normal-student swaps awaiting completion</small></article>
      <article className="admin-card"><span>Requests to review</span><strong>{pendingRequests}</strong><small>Requests awaiting a coordinator decision</small></article>
    </div>
    <div className="admin-card workflow-section"><div className="workflow-section-heading"><div><h3>Normal-student group swaps</h3><p>Open and completed swaps submitted by normal students.</p></div><span>{dashboard.normalStudentSwaps.length} total</span></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Current group</th><th>Requested groups</th><th>Completed by</th><th>Term</th><th>Status</th></tr></thead><tbody>
      {dashboard.normalStudentSwaps.map((swap) => <tr key={swap._id}><td>{swap.requester?.fullName} · {swap.requester?.studentId}</td><td>{swap.currentGroup}</td><td>{swap.desiredGroups.join(', ')}</td><td>{swap.completedBy?.fullName || '—'}</td><td>{swap.term?.name || '—'}</td><td>{swap.status}</td></tr>)}
      {!dashboard.normalStudentSwaps.length && <tr><td colSpan="6">No open or completed swaps.</td></tr>}
    </tbody></table></div></div>
    <div className="admin-card workflow-section"><div className="workflow-section-heading"><div><h3>Advising-student workflow</h3><p>Review each student's latest schedule and outstanding requests.</p></div><span>{advisingStudents.length} students</span></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Schedule</th><th>Version</th><th>Workflow states</th><th>Requests</th><th>Updated</th></tr></thead><tbody>
      {advisingStudents.map((item) => <tr key={item.student.id}><td>{item.student.fullName} · {item.student.studentId}</td><td>{item.schedule?.status || 'No schedule'}</td><td>{item.schedule?.version || '—'}</td><td>{item.states.join(', ') || '—'}</td><td>{item.requests.length}</td><td>{date(item.schedule?.updatedAt)}</td></tr>)}
      {!dashboard.advisingWorkflow.length && <tr><td colSpan="6">No advising students.</td></tr>}
    </tbody></table></div></div>
    <div className="admin-card">
      <h3>Mandatory-course removal requests</h3>
      <div className="filter-menu-toolbar"><FilterMenu title="Filter mandatory-course requests" activeFilters={activeRemovalFilters} onClear={clearRemovalFilters} onApply={() => setRemovalFilters({ ...draftRemovalFilters })}>
        <section className="filter-menu-section"><h3>Request</h3><label className="admin-field">Search<TextInput value={draftRemovalFilters.search} maxLength={100} onChange={(event) => updateRemovalFilter('search', event.target.value)} placeholder="Student ID, course code, Advisor, or email" /></label><label className="admin-field">Status<select value={draftRemovalFilters.status} onChange={(event) => updateRemovalFilter('status', event.target.value)}><option value="">All statuses</option><option value="requiresAction">Requires action</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="settled">Settled</option><option value="completed">Completed</option><option value="withdrawn">Withdrawn</option></select></label></section>
        <section className="filter-menu-section"><h3>Advisor and date</h3><label className="admin-field">Advisor<select value={draftRemovalFilters.advisor} onChange={(event) => updateRemovalFilter('advisor', event.target.value)}><option value="">All advisors</option>{removalAdvisors.map((advisor) => <option key={advisor.email} value={advisor.email}>{advisor.name} · {advisor.email}</option>)}</select></label><label className="admin-field">Submission date<TextInput type="date" value={draftRemovalFilters.date} onChange={(event) => updateRemovalFilter('date', event.target.value)} /></label></section>
      </FilterMenu><span className="slot-change-result-count">{removalLoading ? 'Updating…' : `${removalRequests.length} requests`}</span></div>
      <ActiveFilterChips filters={activeRemovalFilters} />
      {removalMessage && <div className="admin-message" role="alert">{removalMessage}</div>}
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Submitted</th><th>Student</th><th>Course</th><th>Advisor</th><th>Reason</th><th>Status</th><th>Decision</th><th>Details</th></tr></thead><tbody>
        {removalRequests.map((request) => <tr key={request._id}><td>{date(request.createdAt)}</td><td>{request.student?.fullName || 'Student'} · {request.studentId || request.student?.studentId || 'ID unavailable'}</td><td><strong>{request.mandatoryCourseRemoval?.courseCode || request.mandatoryCourseRemoval?.course?.code || 'Course unavailable'}</strong><br /><small>{request.mandatoryCourseRemoval?.course?.name || ''}</small></td><td>{request.requestedBy?.name || 'Advisor unavailable'}<br /><small>{request.requestedBy?.email || '—'}</small></td><td>{request.details || '—'}</td><td>{request.status}</td><td>{request.status === 'requiresAction' ? removalDecision?.requestId === request._id ? <div className="admin-form"><label className="admin-field">Response note (optional)<textarea rows={3} maxLength={1000} value={removalResponseNote} onChange={(event) => setRemovalResponseNote(event.target.value)} placeholder="Add a response for the student" /></label><span className="directory-actions"><button className={removalDecision.decision === 'approved' ? 'admin-primary' : 'admin-danger'} disabled={busyId === request._id} onClick={() => decide(request._id, removalDecision.decision, removalResponseNote)}>{busyId === request._id ? 'Saving…' : `Confirm ${removalDecision.decision}`}</button><button className="admin-secondary" type="button" disabled={busyId === request._id} onClick={() => { setRemovalDecision(null); setRemovalResponseNote(''); }}>Cancel</button></span></div> : <span className="directory-actions"><button className="admin-primary" disabled={busyId === request._id} onClick={() => { setRemovalDecision({ requestId: request._id, decision: 'approved' }); setRemovalResponseNote(''); }}>Approve</button><button className="admin-danger" disabled={busyId === request._id} onClick={() => { setRemovalDecision({ requestId: request._id, decision: 'rejected' }); setRemovalResponseNote(''); }}>Reject</button></span> : <>{request.decidedByName || 'System'} · {date(request.decidedAt)}</>}</td><td><button type="button" className="admin-secondary" aria-expanded={selectedRemovalId === request._id} onClick={() => setSelectedRemovalId((current) => current === request._id ? '' : request._id)}>{selectedRemovalId === request._id ? 'Hide details' : 'View details'}</button></td></tr>)}
        {!removalRequests.length && <tr><td colSpan="8">{removalLoading ? 'Loading mandatory-course removal requests…' : 'No mandatory-course removal requests match these filters.'}</td></tr>}
      </tbody></table></div>
      {selectedRemoval && <section className="admin-card" aria-labelledby="removal-request-details-title" style={{ marginTop: 16 }}>
        <div className="admin-card-title"><div><h3 id="removal-request-details-title">Mandatory-course removal request details</h3><p>Submitted {date(selectedRemoval.createdAt)}</p></div><button type="button" className="admin-secondary" onClick={() => setSelectedRemovalId('')}>Close details</button></div>
        <dl className="request-detail-grid">
          <div><dt>Student</dt><dd>{selectedRemoval.student?.fullName || 'Student'} · {selectedRemoval.studentId || selectedRemoval.student?.studentId || 'ID unavailable'}</dd></div>
          <div><dt>Course</dt><dd>{selectedRemoval.mandatoryCourseRemoval?.courseCode || selectedRemoval.mandatoryCourseRemoval?.course?.code || 'Course unavailable'} · {selectedRemoval.mandatoryCourseRemoval?.course?.name || 'Name unavailable'}</dd></div>
          <div><dt>Advisor</dt><dd>{selectedRemoval.requestedBy?.name || 'Advisor unavailable'} · {selectedRemoval.requestedBy?.email || 'Email unavailable'}</dd></div>
          <div><dt>Request status</dt><dd>{selectedRemoval.status}</dd></div>
          <div><dt>Reason type</dt><dd>{selectedRemoval.mandatoryCourseRemoval?.reasonType || 'Not recorded'}</dd></div>
          <div><dt>Submitted</dt><dd>{date(selectedRemoval.createdAt)}</dd></div>
          <div className="request-detail-wide"><dt>Advisor explanation</dt><dd>{selectedRemoval.details || 'No explanation provided.'}</dd></div>
          {selectedRemoval.decidedAt && <div><dt>Decision recorded</dt><dd>{selectedRemoval.decidedByName || 'System'} · {date(selectedRemoval.decidedAt)}</dd></div>}
        </dl>
      </section>}
    </div>
    <div className="admin-card"><h3>Requests</h3><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Submitted</th><th>Student</th><th>Request</th><th>Details</th><th>Status</th><th>Decision</th></tr></thead><tbody>
      {otherRequests.map((request) => <tr key={request._id}><td>{date(request.createdAt)}</td><td>{request.student?.fullName} · {request.student?.studentId}</td><td>{labels[request.type]}</td><td>{request.type === 'exitExam' ? <><strong>{request.exitExam?.courseCode || request.relatedId}</strong> · {request.exitExam?.course?.name || 'Course'}<br /><small>{request.exitExam?.reasonType === 'courseNotOffered' ? 'Course not offered' : 'No valid placement'} · {request.details}</small></> : request.details || request.relatedId || '—'}</td><td>{request.status}</td><td>{request.status === 'requiresAction' ? <span className="directory-actions"><button className="admin-primary" disabled={busyId === request._id} onClick={() => decide(request._id, 'approved')}>Approve</button><button className="admin-danger" disabled={busyId === request._id} onClick={() => decide(request._id, 'rejected')}>Reject</button></span> : `${request.decidedByName || 'System'} · ${date(request.decidedAt)}`}</td></tr>)}
      {!otherRequests.length && <tr><td colSpan="6">No other requests yet.</td></tr>}
    </tbody></table></div><p className="admin-help">Workflow states are derived from saved schedules, request decisions, and wallet transactions. Advisors cannot edit coordinator request status.</p></div>
    <ExtraHoursRequests />
    <ExitExamRequests />
    <GraduationPlansList role="coordinator" />
  </section>;
}
