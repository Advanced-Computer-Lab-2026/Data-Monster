import React, { useCallback, useEffect, useState } from 'react';
import { schedulesApi, studentsApi } from '../services/api.js';
import SlotChangeComparison from './SlotChangeComparison.jsx';
import { describeSlotChangeStatus } from '../utils/slotChangeStatus.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';

// Req 41 / 42: slot-change requests submitted from the student's schedule (Req 40).
// mode="student": the advising student sees status and response, and can withdraw a Pending request.
// mode="staff":   the assigned Advisor answers a Pending request with a note and an optional replacement slot.
const slotText = (slot) => (slot ? `${slot.groupNumber} · ${slot.day} ${slot.startTime}–${slot.endTime}${slot.room ? ` · ${slot.room}` : ''}` : '—');
const when = (value) => (value ? new Date(value).toLocaleString() : '—');

export default function SlotChangeRequestsPanel({ mode = 'student', studentId, refreshKey = 0 }) {
  const { requestConfirmation } = useConfirmation();
  const [requests, setRequests] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [responding, setResponding] = useState(null);
  const [decision, setDecision] = useState('approved');
  const [note, setNote] = useState('');
  const [comparison, setComparison] = useState(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState('');
  const [replacementSlotId, setReplacementSlotId] = useState('');
  const base = `/${encodeURIComponent(studentId || '')}`;

  const load = useCallback(async () => {
    if (!studentId) return;
    try {
      const { data } = mode === 'staff'
        ? await schedulesApi.get(`/advising${base}/slot-change-requests`)
        : await studentsApi.get(`${base}/schedule/slot-change-requests`);
      setRequests(data.requests || []);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load slot-change requests.'); }
  }, [base, mode, studentId]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const withdraw = async (request) => {
    requestConfirmation({ action: 'withdraw', itemName: `${request.componentType} slot-change request for ${request.course.code}`, successMessage: 'Slot-change request withdrawn. Your advisor was notified.', onConfirm: async () => {
      setBusy(true); setMessage('');
      try { const { data } = await studentsApi.patch(`${base}/schedule/slot-change-requests/${request.id}/withdraw`); await load(); setMessage(`${data.message}. Your advisor was notified.`); }
      catch (error) { const text = error.response?.data?.message || 'Unable to withdraw the request.'; setMessage(text); await load(); throw new Error(text); }
      finally { setBusy(false); }
    } });
  };

  const startResponse = async (request, nextDecision) => {
    setResponding(request); setDecision(nextDecision); setNote(''); setReplacementSlotId(''); setComparison(null); setComparisonError(''); setMessage('');
    if (nextDecision !== 'approved' || !request.term?.id) return;
    setComparisonLoading(true);
    try {
      const { data } = await schedulesApi.get(`/advising${base}/slot-change-requests/${request.id}/alternatives`);
      setComparison(data);
    } catch (error) { setComparisonError(error.response?.data?.message || 'Unable to compare available slots.'); }
    finally { setComparisonLoading(false); }
  };

  const respond = async (event) => {
    event.preventDefault();
    if (!responding) return;
    setBusy(true); setMessage('');
    try {
      const body = { decision, note };
      if (decision === 'approved' && replacementSlotId) body.replacementSlotId = replacementSlotId;
      const { data } = await schedulesApi.patch(`/advising${base}/slot-change-requests/${responding.id}/decision`, body);
      setResponding(null); setComparison(null); await load(); setMessage(`${data.message} The student was notified.`);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to record the response.'); await load(); }
    finally { setBusy(false); }
  };

  const staff = mode === 'staff';
  return <div className="admin-card">
    <h3>{staff ? 'Slot-change requests' : 'Your requests'}</h3>
    {staff && <p>Answer pending requests and, when approving, choose a replacement slot. The schedule then returns to draft for review.</p>}
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>Course</th><th>Component</th><th>Current slot</th><th>Submitted</th><th>Status</th><th>Response</th><th>Replacement slot</th><th>Action</th></tr></thead>
      <tbody>
        {requests.map((request) => <tr key={request.id}>
          <td><strong>{request.course.code || 'Course'}</strong>{request.course.name ? ` · ${request.course.name}` : ''}<br /><small>{request.term?.name || ''}{request.preferenceNote ? ` · Preference: ${request.preferenceNote}` : ''}</small></td>
          <td>{request.componentType}</td>
          <td>{slotText(request.currentSlot)}</td>
          <td>{when(request.requestedAt)}</td>
          <td><span className={`request-status-badge ${describeSlotChangeStatus(request.status, request.statusLabel).className}`} data-status={request.status}>{describeSlotChangeStatus(request.status, request.statusLabel).label}</span>{request.withdrawnAt ? <><br /><small>{when(request.withdrawnAt)}</small></> : null}</td>
          <td>{request.response ? <>{request.response.note || '—'}<br /><small>{request.response.by || 'Staff'}{request.response.role ? ` · ${request.response.role}` : ''} · {when(request.response.at)}</small></> : '—'}</td>
          <td>{request.replacementSlot ? slotText(request.replacementSlot) : '—'}</td>
          <td>{request.status !== 'pending' ? '—' : staff
            ? <span className="directory-actions"><button type="button" className="admin-primary" disabled={busy} onClick={() => startResponse(request, 'approved')}>Approve</button><button type="button" className="admin-danger" disabled={busy} onClick={() => startResponse(request, 'rejected')}>Reject</button></span>
            : <button type="button" className="admin-secondary" disabled={busy || !request.canWithdraw} onClick={() => withdraw(request)}>Withdraw</button>}</td>
        </tr>)}
        {!requests.length && <tr><td colSpan="8">No slot-change requests.</td></tr>}
      </tbody>
    </table></div>
    {staff && responding && <form className="admin-form" onSubmit={respond} style={{ marginTop: 16 }}>
      <h4>{decision === 'approved' ? 'Approve' : 'Reject'} {responding.course.code} {responding.componentType} request</h4>
      <div className="admin-form-grid">
        {decision === 'approved' && <div style={{ gridColumn: '1 / -1' }}>
          {comparisonLoading && <div className="slot-compare-loading">Comparing available slots…</div>}
          {comparisonError && <div className="admin-message" role="alert">{comparisonError}</div>}
          {!comparisonLoading && comparison && <><SlotChangeComparison comparison={comparison} selectable selectedSlotId={replacementSlotId} onSelect={setReplacementSlotId} />{replacementSlotId && <button type="button" className="admin-secondary" style={{ marginTop: 8 }} onClick={() => setReplacementSlotId('')}>Clear replacement selection</button>}</>}
        </div>}
        <label className="admin-field" style={{ gridColumn: '1 / -1' }}>Response note (optional)
          <textarea rows="3" maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Explain your decision to the student" />
        </label>
      </div>
      <div className="directory-actions">
        <button className={decision === 'approved' ? 'admin-primary' : 'admin-danger'} disabled={busy || (decision === 'approved' && !replacementSlotId)}>{busy ? 'Saving…' : `Confirm ${decision === 'approved' ? 'approval' : 'rejection'}`}</button>
        <button type="button" className="admin-secondary" onClick={() => { setResponding(null); setComparison(null); }}>Cancel</button>
      </div>
    </form>}
  </div>;
}
