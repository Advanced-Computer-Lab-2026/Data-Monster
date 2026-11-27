import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { advisorApi } from '../services/api.js';
import useDialogFocus from '../hooks/useDialogFocus.js';
import AsyncState from '../components/AsyncState.jsx';

const statusLabels = { requiresAction: 'Awaiting Coordinator decision', approved: 'Approved', settled: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };

export default function ExtraHoursRequestPanel({ student }) {
  const [options, setOptions] = useState(null);
  const [optionsError, setOptionsError] = useState('');
  const [selected, setSelected] = useState([]);
  const [requestedAmount, setRequestedAmount] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [withdrawTarget, setWithdrawTarget] = useState('');
  const [withdrawNote, setWithdrawNote] = useState('');
  const withdrawDialogRef = useDialogFocus(Boolean(withdrawTarget), () => { if (!busy) setWithdrawTarget(''); });
  const sid = student.id || student._id;
  // Req 96: this student's extra-hours requests, with Withdraw while awaiting a Coordinator decision.
  const [requests, setRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState('');
  const optionsRequestRef = useRef(0);
  const loadRequests = useCallback(async () => {
    setRequestsLoading(true); setRequestsError('');
    try { const { data } = await advisorApi.get('/extra-hours-requests', { params: { studentId: student.studentId || sid } }); setRequests(data.requests || []); }
    catch (error) { setRequests([]); setRequestsError(error.response?.data?.message || 'Unable to load extra-hours requests.'); }
    finally { setRequestsLoading(false); }
  }, [sid, student.studentId]);
  useEffect(() => { loadRequests(); }, [loadRequests]);
  const withdraw = async (requestId) => {
    setWithdrawNote('');
    setMessage('');
    setWithdrawTarget(requestId);
  };
  const confirmWithdraw = async () => {
    if (!withdrawTarget || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const { data } = await advisorApi.patch(`/extra-hours-requests/${encodeURIComponent(withdrawTarget)}/withdraw`, { note: withdrawNote.trim() });
      setMessage(data.message || 'Extra-hours request withdrawn.');
      setWithdrawTarget('');
      await loadRequests();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to withdraw the request.');
    } finally { setBusy(false); }
  };
  const loadOptions = useCallback(async () => {
    const requestId = ++optionsRequestRef.current;
    setOptionsError('');
    try {
      const { data } = await advisorApi.get(`/advising-students/${encodeURIComponent(sid)}/extra-hours-options`);
      if (requestId === optionsRequestRef.current) setOptions(data);
    } catch (error) {
      if (requestId === optionsRequestRef.current) setOptionsError(error.response?.data?.message || 'Unable to load extra-hours options.');
    }
  }, [sid]);
  useEffect(() => { loadOptions(); return () => { optionsRequestRef.current += 1; }; }, [loadOptions]);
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
    {!options && optionsError ? <AsyncState error={optionsError} onRetry={loadOptions} /> : !options ? <AsyncState loading loadingText="Loading request options…" /> : options.probation ? <div className="extra-hours-blocked" role="status"><strong>Extra hours unavailable</strong><span>Students on academic probation cannot request extra hours.</span></div> : <form className="admin-form extra-hours-request-form" onSubmit={submit}>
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
      {requestsLoading ? <tr><td colSpan="7" role="status">Loading extra-hours requests…</td></tr> : requestsError ? <tr><td colSpan="7" role="alert">{requestsError} <button type="button" className="admin-secondary" onClick={loadRequests}>Retry</button></td></tr> : requests.map((request) => <tr key={request._id}>
        <td>{new Date(request.createdAt).toLocaleString()}</td>
        <td>{(request.extraHours?.courses || []).map((course) => course.courseCode).join(', ') || '—'}</td>
        <td>{request.extraHours?.requestedAmount ?? '—'}</td>
        <td>{statusLabels[request.status] || request.status}{request.status === 'withdrawn' && request.extraHours?.withdrawnAt && <><br /><small>{new Date(request.extraHours.withdrawnAt).toLocaleString()}</small></>}</td>
        <td>{request.extraHours?.paymentStatus || '—'}</td>
        <td>{request.decisionNote || request.extraHours?.withdrawalNote || '—'}</td>
        <td>{request.canWithdraw ? <button type="button" className="admin-danger" disabled={busy} onClick={() => withdraw(request._id)}>Withdraw</button> : '—'}</td>
      </tr>)}
      {!requestsLoading && !requestsError && !requests.length && <tr><td colSpan="7">No extra-hours requests for this student yet.</td></tr>}
    </tbody></table></div></section>
    {withdrawTarget && <div className="workflow-request-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setWithdrawTarget(''); }}>
      <section ref={withdrawDialogRef} tabIndex={-1} className="admin-card workflow-request-modal extra-hours-withdraw-dialog" role="dialog" aria-modal="true" aria-labelledby="extra-hours-withdraw-title" aria-describedby="extra-hours-withdraw-description">
        <header className="admin-card-title"><div><span className="admin-eyebrow">WITHDRAW REQUEST</span><h3 id="extra-hours-withdraw-title">Withdraw extra-hours request?</h3><p id="extra-hours-withdraw-description">The Coordinator will see this request was withdrawn. You may add an optional note.</p></div></header>
        <label className="admin-field">Note (optional)<textarea rows={4} maxLength={1000} value={withdrawNote} onChange={(event) => setWithdrawNote(event.target.value)} placeholder="Add a short reason for withdrawing" /></label>
        {message && <div className="admin-message" role="alert">{message}</div>}
        <div className="directory-actions"><button type="button" className="admin-secondary" disabled={busy} onClick={() => setWithdrawTarget('')}>Cancel</button><button type="button" className="admin-danger" disabled={busy} onClick={confirmWithdraw}>{busy ? 'Withdrawing…' : 'Confirm withdrawal'}</button></div>
      </section>
    </div>}
  </section>;
}
