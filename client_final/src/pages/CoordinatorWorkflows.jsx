import React, { useCallback, useEffect, useState } from 'react';
import { coordinatorApi, schedulesApi } from '../services/api.js';

const date = (value) => value ? new Date(value).toLocaleString() : '—';
const requestLabel = (type) => String(type || '').replaceAll(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());

export default function CoordinatorWorkflows() {
  const [dashboard, setDashboard] = useState({ workflows: [], normalStudentSwaps: [], grouped: {} });
  const [requests, setRequests] = useState([]);
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    try {
      const [workflowResult, requestResult] = await Promise.all([
        coordinatorApi.get('/workflow-dashboard'), coordinatorApi.get('/exit-exam-requests')
      ]);
      setDashboard(workflowResult.data);
      setRequests(requestResult.data.requests || []);
      setMessage('');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load the workflow dashboard.');
    }
  }, []);
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const decide = async (requestId, decision) => {
    setBusyId(requestId); setMessage('');
    try {
      await coordinatorApi.patch(`/exit-exam-requests/${requestId}/decision`, { decision, note: notes[requestId] || '' });
      setMessage(`Exit-exam request ${decision}.`);
      await load();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to save the decision.');
    } finally { setBusyId(''); }
  };
  const decideSlotChange = async (request, decision) => {
    setBusyId(request.id); setMessage('');
    try {
      await schedulesApi.patch(`/${request.scheduleId}/slot-change-requests/${request.id}/decision`, { decision });
      setMessage(`Slot-change request ${decision}.`);
      await load();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to save the slot-change decision.');
    } finally { setBusyId(''); }
  };
  const processSchedule = async (item) => {
    setBusyId(item.student.id); setMessage('');
    try {
      await schedulesApi.patch(`/students/${item.student.id}/process`, { termId: item.schedule?.term?._id || item.schedule?.term });
      setMessage(`Schedule processed for ${item.student.fullName}.`);
      await load();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to process the schedule.');
    } finally { setBusyId(''); }
  };

  const grouped = dashboard.grouped || {};
  const workflows = dashboard.workflows || [];
  const pendingExitExam = requests.filter((request) => request.status === 'requiresAction').length;
  const awaitingAction = workflows.filter((item) => item.awaitingAction?.length).length + pendingExitExam;
  const draftSchedules = workflows.filter((item) => item.schedule?.status === 'draft').length;
  const processedSchedules = workflows.filter((item) => item.schedule?.status === 'processed').length;
  const displayStatus = (status) => String(status || 'Not started').replace(/([a-z])([A-Z])/g, '$1 $2');
  return <section className="admin-workspace">
    <div className="admin-heading workflow-heading"><div><span className="admin-eyebrow">COORDINATOR WORKSPACE</span><h2>Workflow overview</h2><p>Check schedule progress and handle requests that need a decision.</p></div><span className="workflow-live"><i /> Updates automatically</span></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="workflow-stats">
      <article><span>Students</span><strong>{workflows.length}</strong><small>Normal and advising</small></article>
      <article><span>Needs attention</span><strong>{awaitingAction}</strong><small>Pending requests and decisions</small></article>
      <article><span>Draft schedules</span><strong>{draftSchedules}</strong><small>Still in progress</small></article>
      <article><span>Processed schedules</span><strong>{processedSchedules}</strong><small>Completed workflow</small></article>
    </div>
    <div className="workflow-group-grid">
      <section className="admin-card workflow-group-card"><h3>Students by type</h3>{Object.entries(grouped.byStudentType || {}).map(([key, value]) => <div className="workflow-group-row" key={key}><span>{key === 'normal' ? 'Normal students' : 'Advising students'}</span><strong>{value}</strong></div>)}{!Object.keys(grouped.byStudentType || {}).length && <p>No student records.</p>}</section>
      <section className="admin-card workflow-group-card"><h3>Students by advisor</h3><div className="workflow-group-list">{Object.entries(grouped.byAdvisor || {}).map(([key, value]) => <div className="workflow-group-row" key={key}><span>{key === 'unassigned' ? 'Unassigned' : key}</span><strong>{value}</strong></div>)}{!Object.keys(grouped.byAdvisor || {}).length && <p>No advisor assignments.</p>}</div></section>
      <section className="admin-card workflow-group-card"><h3>Requests by type</h3><div className="workflow-group-list">{Object.entries(grouped.byRequestType || {}).map(([key, value]) => <div className="workflow-group-row" key={key}><span>{requestLabel(key)}<small>{value.awaitingAction} awaiting action</small></span><strong>{value.total}</strong></div>)}{!Object.keys(grouped.byRequestType || {}).length && <p>No requests.</p>}</div></section>
    </div>
    <div className="admin-card workflow-table-card"><div className="workflow-section-heading"><div><h3>Student progress</h3><p>Current status, next step, and pending decisions.</p></div><span>{workflows.length} students</span></div><div className="admin-table-wrap"><table className="admin-table workflow-table"><thead><tr><th>Student</th><th>Advisor</th><th>Status and next step</th><th>Pending requests</th><th>Last updated</th><th>Action</th></tr></thead>
      <tbody>{workflows.map((item) => <tr key={item.student.id}><td><strong>{item.student.fullName}</strong><small>{item.student.studentId} · {item.student.studentType === 'normal' ? 'Normal' : 'Advising'}</small></td><td>{item.student.assignedAdvisorEmail || 'Unassigned'}</td><td><span className="workflow-status">{displayStatus(item.workflowStatus)}</span><small>{displayStatus(item.blockingStep || 'No blocking step')}</small>{item.schedule?.blockingIssues?.length ? <ul className="workflow-issues">{item.schedule.blockingIssues.map((issue, index) => <li key={index}>{issue}</li>)}</ul> : null}</td><td>{item.awaitingAction?.length ? <ul className="workflow-pending-list">{item.awaitingAction.map((request) => <li key={request.id}>{request.type === 'slotChange' ? <><span>Slot change{request.preferenceNote ? ` · ${request.preferenceNote}` : ''}</span><div className="directory-actions"><button className="admin-primary" disabled={busyId === request.id} onClick={() => decideSlotChange(request, 'approved')}>Approve</button><button className="admin-danger" disabled={busyId === request.id} onClick={() => decideSlotChange(request, 'rejected')}>Reject</button></div></> : requestLabel(request.type)}</li>)}</ul> : <span className="workflow-muted">None</span>}</td><td>{date(item.schedule?.updatedAt)}</td><td>{item.schedule && item.schedule.status !== 'processed' ? <button className="admin-primary" disabled={busyId === item.student.id || Boolean(item.blockingStep?.includes('approval-and-payment') || item.blockingStep?.includes('slot-change-review'))} onClick={() => processSchedule(item)}>Process schedule</button> : <span className="workflow-muted">—</span>}</td></tr>)}
        {!workflows.length && <tr><td colSpan="6">No student workflows found.</td></tr>}</tbody>
    </table></div></div>
    <div className="admin-card workflow-table-card"><div className="workflow-section-heading"><div><h3>Normal-student schedule swaps</h3><p>Open and completed swap requests.</p></div><span>{(dashboard.normalStudentSwaps || []).length} swaps</span></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Current group</th><th>Requested groups</th><th>Term</th><th>Status</th><th>Completed by</th></tr></thead>
      <tbody>{(dashboard.normalStudentSwaps || []).map((swap) => <tr key={swap._id}><td>{swap.requester?.fullName} · {swap.requester?.studentId}</td><td>{swap.currentGroup}</td><td>{(swap.desiredGroups || []).join(', ')}</td><td>{swap.term?.name || '—'}</td><td>{swap.status}</td><td>{swap.completedBy?.fullName || '—'}</td></tr>)}{!(dashboard.normalStudentSwaps || []).length && <tr><td colSpan="6">No open or completed swaps.</td></tr>}</tbody>
    </table></div></div>
    <div className="admin-card workflow-table-card"><div className="workflow-section-heading"><div><h3>Exit-exam requests</h3><p>Review student requests and record a response.</p></div><span>{pendingExitExam} pending</span></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Course</th><th>Reason</th><th>Submitted</th><th>Status</th><th>Coordinator response</th><th>Decision</th></tr></thead>
      <tbody>{requests.map((request) => <tr key={request._id}><td>{request.student?.fullName || 'Student'} · {request.student?.studentId || request.studentId}</td><td>{request.relatedId || '—'}</td><td>{request.details}</td><td>{date(request.createdAt)}</td><td>{request.status}</td><td>{request.decisionNote || '—'}{request.decidedByName && <small><br />{request.decidedByName} · {date(request.decidedAt)}</small>}</td><td>{request.status === 'requiresAction' ? <><textarea aria-label="Coordinator response" rows="2" value={notes[request._id] || ''} onChange={(event) => setNotes((current) => ({ ...current, [request._id]: event.target.value }))} /><div className="directory-actions"><button className="admin-primary" disabled={busyId === request._id} onClick={() => decide(request._id, 'approved')}>Approve</button><button className="admin-danger" disabled={busyId === request._id} onClick={() => decide(request._id, 'rejected')}>Reject</button></div></> : 'Resolved'}</td></tr>)}{!requests.length && <tr><td colSpan="7">No exit-exam requests.</td></tr>}</tbody>
    </table></div></div>
  </section>;
}
