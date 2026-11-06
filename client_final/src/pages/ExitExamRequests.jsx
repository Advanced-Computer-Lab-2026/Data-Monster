import React, { useCallback, useEffect, useState } from 'react';
import { coordinatorApi } from '../services/api.js';

// Req 109: the Coordinator approves or rejects an exit-exam request with a required response note.
const when = (value) => (value ? new Date(value).toLocaleString() : '—');

export default function ExitExamRequests() {
  const [status, setStatus] = useState('requiresAction');
  const [requests, setRequests] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState(null);
  const [decision, setDecision] = useState('approved');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try { const { data } = await coordinatorApi.get('/exit-exam-requests', { params: status ? { status } : {} }); setRequests(data.requests || []); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load exit-exam requests.'); }
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const start = (request, nextDecision) => { setDeciding(request); setDecision(nextDecision); setNote(''); setMessage(''); };
  const submit = async (event) => {
    event.preventDefault();
    if (!deciding) return;
    setBusy(true); setMessage('');
    try { const { data } = await coordinatorApi.patch(`/exit-exam-requests/${deciding.id}/decision`, { decision, note }); setDeciding(null); await load(); setMessage(`${data.message} The Advisor and student were notified.`); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to record the decision.'); await load(); }
    finally { setBusy(false); }
  };

  return <div className="admin-card">
    <div className="admin-card-title"><div><h3>Exit-exam requests</h3><p>Approve or reject each request with a note. Approval is re-checked against the student’s current transcript.</p></div>
      <label className="admin-field">Status<select value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="requiresAction">Awaiting decision</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="">All</option>
      </select></label>
    </div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>Submitted</th><th>Student</th><th>Course</th><th>Reason</th><th>Advisor</th><th>Status</th><th>Decision</th></tr></thead>
      <tbody>
        {requests.map((request) => <tr key={request.id}>
          <td>{when(request.submittedAt)}</td>
          <td>{request.student?.fullName || 'Student'} · {request.student?.studentId || ''}</td>
          <td><strong>{request.course.code}</strong>{request.course.name ? ` · ${request.course.name}` : ''}</td>
          <td>{request.reasonLabel}{request.explanation ? <><br /><small>{request.explanation}</small></> : null}</td>
          <td>{request.requestedBy?.name || '—'}{request.requestedBy?.email ? <><br /><small>{request.requestedBy.email}</small></> : null}</td>
          <td>{request.statusLabel}</td>
          <td>{request.status === 'requiresAction'
            ? <span className="directory-actions"><button type="button" className="admin-primary" disabled={busy} onClick={() => start(request, 'approved')}>Approve</button><button type="button" className="admin-danger" disabled={busy} onClick={() => start(request, 'rejected')}>Reject</button></span>
            : request.decision ? <>{request.decision.note || '—'}<br /><small>{request.decision.by} · {when(request.decision.at)}</small></> : '—'}</td>
        </tr>)}
        {!requests.length && <tr><td colSpan="7">No exit-exam requests.</td></tr>}
      </tbody>
    </table></div>
    {deciding && <form className="admin-form" onSubmit={submit} style={{ marginTop: 16 }}>
      <h4>{decision === 'approved' ? 'Approve' : 'Reject'} exit exam for {deciding.course.code} ({deciding.student?.fullName})</h4>
      <p className="admin-help">{decision === 'approved' ? 'The course can then be represented by an exit exam in the graduation plan.' : 'The course must then be placed in a valid term before the plan can be submitted.'}</p>
      <label className="admin-field">Response note (required)<textarea rows="3" maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} /></label>
      <div className="directory-actions">
        <button className={decision === 'approved' ? 'admin-primary' : 'admin-danger'} disabled={busy || !note.trim()}>{busy ? 'Saving…' : `Confirm ${decision === 'approved' ? 'approval' : 'rejection'}`}</button>
        <button type="button" className="admin-secondary" onClick={() => setDeciding(null)}>Cancel</button>
      </div>
    </form>}
  </div>;
}