import React, { useCallback, useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';

const typesFor = (role) => [
  ...(role === 'advisingStudent' ? [['slotChange', 'Slot change'], ['extraHours', 'Extra hours'], ['deferredCharge', 'Deferred charge']] : []),
  ['graduationPlan', 'Graduation plan'], ['exitExam', 'Exit exam'], ['mandatoryCourseRemoval', 'Mandatory-course removal'], ['financialReversal', 'Financial reversal']
];
const title = (type) => type.replaceAll(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());

export default function StudentRequests({ user }) {
  const types = typesFor(user.role);
  const [type, setType] = useState(types[0][0]);
  const [details, setDetails] = useState('');
  const [relatedId, setRelatedId] = useState('');
  const [requests, setRequests] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const { data } = await studentsApi.get('/action-requests/me'); setRequests(data.requests || []); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load your requests.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setMessage('');
    try { await studentsApi.post('/action-requests/me', { type, details, relatedId }); setDetails(''); setRelatedId(''); setMessage('Request submitted. You will receive an in-app notification when it is resolved.'); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to submit request.'); }
    finally { setBusy(false); }
  };
  const withdraw = async (requestId) => {
    setBusy(true); setMessage('');
    try { await studentsApi.patch(`/action-requests/me/${requestId}/withdraw`); setMessage('Slot-change request withdrawn. Your advisor was notified.'); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to withdraw request.'); }
    finally { setBusy(false); }
  };
  return <section className="admin-workspace"><div className="admin-heading"><div><span className="admin-eyebrow">STUDENT SERVICES</span><h2>My requests</h2><p>Submit a request and follow its system-recorded status and decision.</p></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <form className="admin-card admin-form" onSubmit={submit}><h3>Submit request</h3><div className="admin-form-grid"><label className="admin-field">Request type<select value={type} onChange={(event) => setType(event.target.value)}>{types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="admin-field">Related payment/request ID (optional)<input value={relatedId} onChange={(event) => setRelatedId(event.target.value)} /></label><label className="admin-field" style={{ gridColumn: '1 / -1' }}>Details<textarea rows="4" value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Describe your request" /></label></div><button className="admin-primary" disabled={busy || !details.trim()}>{busy ? 'Submitting…' : 'Submit request'}</button></form>
    <div className="admin-card"><h3>Request history</h3><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Request</th><th>Submitted</th><th>Status</th><th>Decision note</th><th>Decided by</th><th>Action</th></tr></thead><tbody>{requests.map((request) => <tr key={request._id}><td>{title(request.type)}</td><td>{new Date(request.createdAt).toLocaleString()}</td><td>{request.status}</td><td>{request.decisionNote || '—'}</td><td>{request.decidedByName ? `${request.decidedByName} · ${request.decidedByEmail}` : '—'}</td><td>{request.type === 'slotChange' && request.status === 'requiresAction' ? <button className="admin-secondary" disabled={busy} onClick={() => withdraw(request._id)}>Withdraw</button> : '—'}</td></tr>)}{!requests.length && <tr><td colSpan="6">No requests yet.</td></tr>}</tbody></table></div></div>
  </section>;
}
