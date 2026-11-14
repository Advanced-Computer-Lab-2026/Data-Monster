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
  return <section className="admin-card extra-hours-request-panel">
    <header className="extra-hours-panel-heading"><div><span className="admin-eyebrow">ADDITIONAL CREDIT HOURS</span><h3>Request extra hours</h3><p>Choose eligible courses, enter the requested hours, and provide a reason.</p></div></header>
    {message && <div className="admin-message" role="status">{message}</div>}
    {!options ? <p className="extra-hours-loading" role="status">Loading request options…</p> : options.probation ? <div className="extra-hours-blocked" role="status"><strong>Extra hours unavailable</strong><span>Students on academic probation cannot request extra hours.</span></div> : <form className="admin-form extra-hours-request-form" onSubmit={submit}>
      <div className="extra-hours-allowance" aria-label="Extra-hours allowance"><div><span>Standard allowance</span><strong>{options.standardHours} hours</strong></div><div><span>Maximum total</span><strong>{options.maximumHours} hours</strong></div><div><span>Available to request</span><strong>{Math.max(0, options.maximumHours - options.standardHours)} hours</strong></div></div>
      <label className="admin-field extra-hours-request-amount">Requested additional hours<input type="number" min="1" max={Math.max(0, options.maximumHours - options.standardHours)} step="1" placeholder={`1–${Math.max(0, options.maximumHours - options.standardHours)}`} value={requestedAmount} onChange={(event) => setRequestedAmount(event.target.value)} required /></label>
      <fieldset className="admin-field extra-hours-course-selection"><legend>Select courses</legend><p className="extra-hours-course-hint">Select one or more eligible courses. Repeated courses cost EGP 1,000 per hour; other courses cost EGP 800 per hour.</p><div className="admin-table-wrap extra-hours-course-table-wrap"><table className="admin-table extra-hours-course-table"><colgroup><col className="extra-hours-select-col" /><col /><col className="extra-hours-hours-col" /><col className="extra-hours-rate-col" /></colgroup><thead><tr><th scope="col">Select</th><th scope="col">Course</th><th scope="col">Hours</th><th scope="col">Rate</th></tr></thead><tbody>
        {options.courses.map((course) => { const repeated = options.repeatedCourseCodes.includes(course.code); const isSelected = selected.includes(course._id); return <tr key={course._id} className={isSelected ? 'is-selected' : ''}><td className="extra-hours-select-cell"><label className="extra-hours-course-checkbox"><input type="checkbox" checked={isSelected} onChange={() => toggle(course._id)} aria-label={`Select ${course.code}`} /><span>{isSelected ? 'Selected' : 'Select'}</span></label></td><td><strong>{course.code}</strong><span className="extra-hours-course-name">{course.name}</span></td><td>{course.creditHours}</td><td><span className="extra-hours-rate">EGP {repeated ? '1,000' : '800'}</span><small className="extra-hours-rate-unit">per hour{repeated ? ' · repeated' : ''}</small></td></tr>; })}
        {!options.courses.length && <tr><td colSpan="4">No eligible catalogue courses are available for this student.</td></tr>}
      </tbody></table></div></fieldset>
      <div className="extra-hours-estimate"><div><span>Selected course hours</span><strong>{chosen.reduce((sum, course) => sum + Number(course.creditHours || 0), 0)} hours</strong></div><div><span>Estimated cost</span><strong>EGP {estimatedCost.toLocaleString()}</strong></div></div>
      <label className="admin-field extra-hours-reason">Reason<textarea rows={3} maxLength={3000} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain why the student needs additional credit hours." required /></label>
      <div className="extra-hours-submit-row"><span>{chosen.length} course{chosen.length === 1 ? '' : 's'} selected</span><button className="admin-primary" disabled={busy || !chosen.length}>{busy ? 'Submitting…' : 'Submit request'}</button></div>
    </form>}
    <section className="extra-hours-history"><header><div><h4>Extra-hours requests</h4><p>Requests and their Coordinator decisions for this student.</p></div><span>{requests.length} record{requests.length === 1 ? '' : 's'}</span></header>
    <div className="admin-table-wrap extra-hours-history-table-wrap"><table className="admin-table extra-hours-history-table"><colgroup><col className="extra-hours-history-date-col" /><col className="extra-hours-history-courses-col" /><col className="extra-hours-history-hours-col" /><col className="extra-hours-history-status-col" /><col className="extra-hours-history-settlement-col" /><col className="extra-hours-history-note-col" /><col className="extra-hours-history-action-col" /></colgroup><thead><tr><th>Submitted</th><th>Courses</th><th>Hours</th><th>Status</th><th>Settlement</th><th>Coordinator note</th><th>Action</th></tr></thead><tbody>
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
    </tbody></table></div></section>
  </section>;
}
