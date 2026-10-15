import React, { useCallback, useEffect, useState } from 'react';
import { coordinatorApi } from '../services/api.js';

const labels = { graduationPlan: 'Graduation plan', exitExam: 'Exit exam', mandatoryCourseRemoval: 'Mandatory-course removal', extraHours: 'Extra hours', financialReversal: 'Financial reversal', deferredCharge: 'Deferred charge', slotChange: 'Slot change' };
const date = (value) => value ? new Date(value).toLocaleString() : '—';

export default function CoordinatorWorkflows() {
  const [dashboard, setDashboard] = useState({ normalStudentSwaps: [], advisingWorkflow: [] });
  const [requests, setRequests] = useState([]);
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState('');
  const load = useCallback(async () => {
    try {
      const [workflowResult, requestResult] = await Promise.all([coordinatorApi.get('/workflow-dashboard'), coordinatorApi.get('/action-requests')]);
      setDashboard(workflowResult.data); setRequests(requestResult.data.requests || []); setMessage('');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load workflow dashboard.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const decide = async (requestId, decision) => {
    setBusyId(requestId);
    try { await coordinatorApi.patch(`/action-requests/${requestId}/decision`, { decision }); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to save decision.'); }
    finally { setBusyId(''); }
  };

  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">COORDINATOR WORKSPACE</span><h2>Workflow dashboard</h2><p>Review normal-student group swaps, advising workflow states, and requests that need coordinator action.</p></div><button className="admin-secondary" onClick={load}>Refresh</button></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="admin-card"><h3>Normal-student group swaps</h3><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Group</th><th>Desired groups</th><th>Completed by</th><th>Term</th><th>Status</th></tr></thead><tbody>
      {dashboard.normalStudentSwaps.map((swap) => <tr key={swap._id}><td>{swap.requester?.fullName} · {swap.requester?.studentId}</td><td>{swap.currentGroup}</td><td>{swap.desiredGroups.join(', ')}</td><td>{swap.completedBy?.fullName || '—'}</td><td>{swap.term?.name || '—'}</td><td>{swap.status}</td></tr>)}
      {!dashboard.normalStudentSwaps.length && <tr><td colSpan="6">No open or completed swaps.</td></tr>}
    </tbody></table></div></div>
    <div className="admin-card"><h3>Advising-student workflow</h3><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Schedule</th><th>Version</th><th>Workflow states</th><th>Requests</th><th>Updated</th></tr></thead><tbody>
      {dashboard.advisingWorkflow.map((item) => <tr key={item.student.id}><td>{item.student.fullName} · {item.student.studentId}</td><td>{item.schedule?.status || 'No schedule'}</td><td>{item.schedule?.version || '—'}</td><td>{item.states.join(', ') || '—'}</td><td>{item.requests.length}</td><td>{date(item.schedule?.updatedAt)}</td></tr>)}
      {!dashboard.advisingWorkflow.length && <tr><td colSpan="6">No advising students.</td></tr>}
    </tbody></table></div></div>
    <div className="admin-card"><h3>Requests</h3><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Submitted</th><th>Student</th><th>Request</th><th>Details</th><th>Status</th><th>Decision</th></tr></thead><tbody>
      {requests.map((request) => <tr key={request._id}><td>{date(request.createdAt)}</td><td>{request.student?.fullName} · {request.student?.studentId}</td><td>{labels[request.type]}</td><td>{request.details || request.relatedId || '—'}</td><td>{request.status}</td><td>{request.status === 'requiresAction' ? <span className="directory-actions"><button className="admin-primary" disabled={busyId === request._id} onClick={() => decide(request._id, 'approved')}>Approve</button><button className="admin-danger" disabled={busyId === request._id} onClick={() => decide(request._id, 'rejected')}>Reject</button></span> : `${request.decidedByName || 'System'} · ${date(request.decidedAt)}`}</td></tr>)}
      {!requests.length && <tr><td colSpan="6">No requests yet.</td></tr>}
    </tbody></table></div><p className="admin-help">Workflow states are derived from saved schedules, request decisions, and wallet transactions. Advisors cannot edit coordinator request status.</p></div>
  </section>;
}
