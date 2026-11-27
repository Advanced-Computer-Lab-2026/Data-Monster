import React, { useCallback, useEffect, useState } from 'react';
import { coordinatorApi } from '../services/api.js';

// Req 109: the Coordinator approves or rejects an exit-exam request with a required response note.
const when = (value) => (value ? new Date(value).toLocaleString() : '—');

export default function ExitExamRequests() {
  const [status, setStatus] = useState('requiresAction');
  const [requests, setRequests] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState(null);
  const [decision, setDecision] = useState('approved');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try { const { data } = await coordinatorApi.get('/exit-exam-requests', { params: status ? { status } : {} }); setRequests(data.requests || []); setMessage(''); }
    catch (error) { setRequests([]); setMessage(error.response?.data?.message || 'Unable to load exit-exam requests.'); }
    finally { setLoading(false); }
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

  return <div className="admin-workspace exit-exam-requests-page"><div className="admin-card exit-exam-requests-card">
    <div className="admin-card-title exit-exam-requests-heading"><div><h3>Exit-exam requests</h3><p>Approve or reject each request with a note. Approval is re-checked against the student’s current transcript.</p></div>
      <label className="admin-field">Status<select value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="requiresAction">Awaiting decision</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="">All</option>
      </select></label>
    </div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="exit-exam-requests-count" aria-live="polite">{loading ? 'Updating requests…' : `${requests.length} ${requests.length === 1 ? 'request' : 'requests'}`}</div>
    <div className="admin-table-wrap exit-exam-requests-table-wrap" aria-busy={loading}><table className="admin-table exit-exam-requests-table">
      <thead><tr><th>Submitted</th><th>Student</th><th>Course</th><th>Request details</th><th>Status and actions</th></tr></thead>
      <tbody>
        {requests.map((request) => <tr key={request.id}>
          <td data-label="Submitted"><span className="exit-exam-date">{when(request.submittedAt)}</span></td>
          <td data-label="Student"><span className="exit-exam-student"><strong>{request.student?.fullName || 'Student'}</strong><small>{request.student?.studentId || 'ID unavailable'}</small></span></td>
          <td data-label="Course"><span className="exit-exam-course"><strong>{request.course.code}</strong>{request.course.name && <small>{request.course.name}</small>}</span></td>
          <td data-label="Request details"><div className="exit-exam-reason"><strong>{request.reasonLabel}</strong>{request.explanation && <small>{request.explanation}</small>}<span>Requested by {request.requestedBy?.name || '—'}{request.requestedBy?.email && <small>{request.requestedBy.email}</small>}</span></div></td>
          <td data-label="Status and actions"><div className="exit-exam-status-actions"><span className={`workflow-request-status status-${String(request.status || '').replace(/[^a-z]/gi, '').toLowerCase()}`}>{request.statusLabel}</span>{request.status === 'requiresAction'
            ? <span className="directory-actions"><button type="button" className="admin-primary" disabled={busy} onClick={() => start(request, 'approved')}>Approve</button><button type="button" className="admin-danger" disabled={busy} onClick={() => start(request, 'rejected')}>Reject</button></span>
            : request.decision && <div className="exit-exam-decision"><span>{request.decision.note || 'No response note'}</span><small>{request.decision.by} · {when(request.decision.at)}</small></div>}</div></td>
        </tr>)}
        {!requests.length && <tr className="exit-exam-empty-row"><td colSpan="5">{loading ? 'Loading exit-exam requests…' : status ? `No ${status === 'requiresAction' ? 'awaiting' : status} exit-exam requests.` : 'No exit-exam requests found.'}</td></tr>}
      </tbody>
    </table></div>
    {deciding && <form className="admin-form exit-exam-decision-form" onSubmit={submit} style={{ marginTop: 16 }}>
      <h4>{decision === 'approved' ? 'Approve' : 'Reject'} exit exam for {deciding.course.code} ({deciding.student?.fullName})</h4>
      <p className="admin-help">{decision === 'approved' ? 'The course can then be represented by an exit exam in the graduation plan.' : 'The course must then be placed in a valid term before the plan can be submitted.'}</p>
      <label className="admin-field">Response note (required)<textarea rows="3" maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} /></label>
      <div className="directory-actions exit-exam-decision-actions">
        <button className={decision === 'approved' ? 'admin-primary' : 'admin-danger'} disabled={busy || !note.trim()}>{busy ? 'Saving…' : `Confirm ${decision === 'approved' ? 'approval' : 'rejection'}`}</button>
        <button type="button" className="admin-secondary" onClick={() => setDeciding(null)}>Cancel</button>
      </div>
    </form>}
  </div></div>;
}
