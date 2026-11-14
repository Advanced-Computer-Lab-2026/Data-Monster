import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { advisorApi } from '../services/api.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';

const statusLabels = { requiresAction: 'Awaiting Coordinator decision', approved: 'Approved', settled: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };

export default function ExtraHoursRequestPanel({ student }) {
  const { requestConfirmation } = useConfirmation();
  const [options, setOptions] = useState(null);
  const [selected, setSelected] = useState([]);
  const [requestedAmount, setRequestedAmount] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const sid = student.id || student._id;
  // Req 96: this student's extra-hours requests, with Withdraw while awaiting a Coordinator decision.
  const [requests, setRequests] = useState([]);
  const loadRequests = useCallback(async () => {
    try { const { data } = await advisorApi.get('/extra-hours-requests', { params: { studentId: student.studentId || sid } }); setRequests(data.requests || []); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load extra-hours requests.'); }
  }, [sid, student.studentId]);
  useEffect(() => { loadRequests(); }, [loadRequests]);
  const withdraw = async (requestId) => {
    requestConfirmation({ action: 'withdraw', itemName: 'extra-hours request', description: 'Are you sure you want to withdraw this extra-hours request? An optional note for the Coordinator will be requested next.', successMessage: 'Extra-hours request withdrawn.', onConfirm: async () => {
      const note = window.prompt('Optional note for the Coordinator about why this request is withdrawn:', '');
      if (note === null) { const cancelled = new Error('Withdrawal canceled'); cancelled.silent = true; throw cancelled; }
      setBusy(true); setMessage('');
      try { const { data } = await advisorApi.patch(`/extra-hours-requests/${encodeURIComponent(requestId)}/withdraw`, { note }); setMessage(data.message); }
      catch (error) { const text = error.response?.data?.message || 'Unable to withdraw the request.'; setMessage(text); throw new Error(text); }
      finally { setBusy(false); await loadRequests(); }
    } });
  };
  useEffect(() => {
    let active = true;
    advisorApi.get(`/advising-students/${encodeURIComponent(sid)}/extra-hours-options`)
      .then(({ data }) => { if (active) setOptions(data); })
      .catch((error) => { if (active) setMessage(error.response?.data?.message || 'Unable to load extra-hours options.'); });
    return () => { active = false; };
  }, [sid]);
  const chosen = useMemo(() => (options?.courses || []).filter((course) => selected.includes(course._id)), [options, selected]);
  const estimatedCost = chosen.reduce((sum, course) => sum + Number(course.creditHours || 0) * ((options?.repeatedCourseCodes || []).includes(course.code) ? 1000 : 800), 0);
  const toggle = (id) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const { data } = await advisorApi.post(`/advising-students/${encodeURIComponent(sid)}/extra-hours-requests`, { requestedAmount: Number(requestedAmount), reason, courses: chosen.map((course) => ({ courseId: course._id })) });
      setMessage(data.message); setSelected([]); setRequestedAmount(''); setReason(''); await loadRequests();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to submit extra-hours request.'); }
    finally { setBusy(false); }
  };
  return <div className="admin-card">
    <h3>Request extra hours</h3>
    <p>Choose the courses and requested hours. Repeated courses are priced at EGP 1,000 per hour; new courses at EGP 800 per hour.</p>
    {message && <div className="admin-message" role="status">{message}</div>}
    {!options ? <p>Loading request options…</p> : options.probation ? <p role="status">Students on probation cannot receive extra hours.</p> : <form className="admin-form" onSubmit={submit}>
      <p>Standard allowance: {options.standardHours} hours. Maximum total: {options.maximumHours} hours.</p>
      <label className="admin-field">Requested additional hours<input type="number" min="1" max={Math.max(0, options.maximumHours - options.standardHours)} step="1" placeholder={`1–${Math.max(0, options.maximumHours - options.standardHours)}`} value={requestedAmount} onChange={(event) => setRequestedAmount(event.target.value)} required /></label>
      <fieldset className="admin-field"><legend>Courses</legend><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Select</th><th>Course</th><th>Hours</th><th>Rate</th></tr></thead><tbody>
        {options.courses.map((course) => { const repeated = options.repeatedCourseCodes.includes(course.code); return <tr key={course._id}><td><input type="checkbox" checked={selected.includes(course._id)} onChange={() => toggle(course._id)} aria-label={`Select ${course.code}`} /></td><td>{course.code} · {course.name}</td><td>{course.creditHours}</td><td>EGP {repeated ? '1,000' : '800'}/hour{repeated ? ' (repeated)' : ''}</td></tr>; })}
        {!options.courses.length && <tr><td colSpan="4">No catalogue courses are available for this student.</td></tr>}
      </tbody></table></div></fieldset>
      <p>Selected course hours: {chosen.reduce((sum, course) => sum + Number(course.creditHours || 0), 0)} · Estimated cost: EGP {estimatedCost.toLocaleString()}</p>
      <label className="admin-field">Reason<textarea rows={3} maxLength={3000} value={reason} onChange={(event) => setReason(event.target.value)} required /></label>
      <button className="admin-primary" disabled={busy || !chosen.length}>{busy ? 'Submitting…' : 'Submit request'}</button>
    </form>}
    <h4>Extra-hours requests for this student</h4>
    <p>A request can be withdrawn only while it is awaiting a Coordinator decision. Approved, rejected, paid or deferred requests cannot be withdrawn; approved requests use the cancellation or refund flow.</p>
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Submitted</th><th>Courses</th><th>Hours</th><th>Status</th><th>Settlement</th><th>Coordinator note</th><th>Action</th></tr></thead><tbody>
      {requests.map((request) => <tr key={request._id}>
        <td>{new Date(request.createdAt).toLocaleString()}</td>
        <td>{(request.extraHours?.courses || []).map((course) => course.courseCode).join(', ') || '—'}</td>
        <td>{request.extraHours?.requestedAmount ?? '—'}</td>
        <td>{statusLabels[request.status] || request.status}{request.status === 'withdrawn' && request.extraHours?.withdrawnAt && <><br /><small>{new Date(request.extraHours.withdrawnAt).toLocaleString()}</small></>}</td>
        <td>{request.extraHours?.paymentStatus || '—'}</td>
        <td>{request.decisionNote || request.extraHours?.withdrawalNote || '—'}</td>
        <td>{request.canWithdraw ? <button type="button" className="admin-danger" disabled={busy} onClick={() => withdraw(request._id)}>Withdraw</button> : '—'}</td>
      </tr>)}
      {!requests.length && <tr><td colSpan="7">No extra-hours requests for this student yet.</td></tr>}
    </tbody></table></div>
  </div>;
}
