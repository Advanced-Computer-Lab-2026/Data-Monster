import React, { useCallback, useEffect, useRef, useState } from 'react';
import { studentsApi } from '../services/api.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';
import AsyncState from '../components/AsyncState.jsx';

// A plain text box (written with createElement so this file can be shared as text in chat).
const TextInput = (props) => React.createElement('input', props);

const typesFor = (role) => [
  ...(role === 'advisingStudent' ? [['extraHours', 'Extra hours'], ['deferredCharge', 'Cancel deferred extra-hours charge']] : []),
  ['graduationPlan', 'Graduation plan'], ['exitExam', 'Exit exam'], ['mandatoryCourseRemoval', 'Mandatory-course removal'], ...(role === 'advisingStudent' ? [['financialReversal', 'Request extra-hours refund']] : [])
];
const money = (value) => `EGP ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const title = (type) => type.replaceAll(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());
const requestStatus = (status) => ({ requiresAction: 'Pending', approved: 'Approved', settled: 'Approved', completed: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' })[status] || title(status || 'pending');
const statusIcon = (status) => ({ requiresAction: '◷', approved: '✓', settled: '✓', completed: '✓', rejected: '!', withdrawn: '↶' })[status] || '•';
const formatRequestDate = (value, includeSeconds = false) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: 'numeric', minute: '2-digit', ...(includeSeconds ? { second: '2-digit' } : {}), hour12: true,
}).format(new Date(value));
const relativeRequestDate = (value) => {
  const deltaSeconds = (new Date(value).getTime() - Date.now()) / 1000;
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  const [unit, seconds] = units.find(([, secondsPerUnit]) => Math.abs(deltaSeconds) >= secondsPerUnit) || ['minute', 60];
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round(deltaSeconds / seconds), unit);
};

export default function StudentRequests({ user, embedded = false }) {
  const { requestConfirmation } = useConfirmation();
  const types = typesFor(user.role);
  const [type, setType] = useState(types[0][0]);
  const [details, setDetails] = useState('');
  const [relatedId, setRelatedId] = useState('');
  const [requests, setRequests] = useState([]);
  const [historyFilter, setHistoryFilter] = useState('all');
  const [eligibleCourses, setEligibleCourses] = useState([]);
  const [message, setMessage] = useState('');
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const [payment, setPayment] = useState(null);
  const [paymentMessage, setPaymentMessage] = useState('');
  const [history, setHistory] = useState(null);
  const [cost, setCost] = useState(null); // Req 88
  const [selectedRequest, setSelectedRequest] = useState(null);
  const firstHistoryRequestRef = useRef(null);
  const [deferDialogOpen, setDeferDialogOpen] = useState(false);
  const activeDialogKey = deferDialogOpen ? 'defer' : payment ? 'payment' : history ? 'history' : cost ? 'cost' : selectedRequest ? 'request' : '';
  const serviceDialogRef = useDialogFocus(Boolean(activeDialogKey), () => {
    if (busy) return;
    if (activeDialogKey === 'defer') setDeferDialogOpen(false);
    else if (activeDialogKey === 'payment') setPayment(null);
    else if (activeDialogKey === 'history') setHistory(null);
    else if (activeDialogKey === 'cost') setCost(null);
    else if (activeDialogKey === 'request') setSelectedRequest(null);
  }, activeDialogKey);
  const [nextInstallment, setNextInstallment] = useState('');
  const load = useCallback(async (showLoading = false) => {
    if (showLoading) setRequestsLoading(true);
    try {
      const { data } = await studentsApi.get('/action-requests/me');
      setRequests(data.requests || []); setEligibleCourses(data.eligibleCourses || []); setRequestsError('');
    }
    catch (error) { setRequestsError(error.response?.data?.message || 'Unable to load your requests.'); }
    finally { if (showLoading) setRequestsLoading(false); }
  }, []);
  useEffect(() => {
    load(true);
    const timer = window.setInterval(() => load(), 15000);
    return () => window.clearInterval(timer);
  }, [load]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('stripe');
    if (!['success', 'cancelled'].includes(result)) return;
    const requestId = params.get('request_id');
    const sessionId = params.get('session_id');
    window.history.replaceState({}, '', `${window.location.pathname}?page=service-requests`);
    if (result === 'cancelled') {
      if (!requestId || !sessionId) {
        setMessage('Stripe Checkout was cancelled. No payment was taken; you can try again from the request.');
        return;
      }
      studentsApi.get(`/extra-hours/${encodeURIComponent(requestId)}/checkout-return`, { params: { session_id: sessionId, result: 'cancelled' } })
        .then(() => { setMessage('Stripe Checkout was cancelled. No payment was taken; you can try again from the request.'); return load(); })
        .catch((error) => setMessage(error.response?.data?.message || 'Checkout was cancelled. No payment was taken; you can try again.'));
      return;
    }
    if (!requestId || !sessionId) {
      setMessage('Returned from Stripe, but payment confirmation details were missing. Check request history shortly.');
      return;
    }
    studentsApi.get(`/extra-hours/${encodeURIComponent(requestId)}/checkout-return`, { params: { session_id: sessionId, result: 'success' } })
      .then(({ data }) => {
        setMessage(data.paymentStatus === 'Paid'
          ? `Stripe confirmed your payment. Reference: ${data.reference || 'available in request history'}.`
          : 'Stripe has not confirmed payment yet. Your request remains unpaid; check history shortly.');
        return load();
      })
      .catch((error) => setMessage(error.response?.data?.message || 'Unable to confirm the Stripe payment yet. Check request history shortly.'));
  }, [load]);
  useEffect(() => {
    if (!payment && !cost && !history && !selectedRequest && !deferDialogOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setPayment(null); setCost(null); setHistory(null); setSelectedRequest(null); setDeferDialogOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [payment, cost, history, selectedRequest, deferDialogOpen]);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setMessage(''); setSubmitError('');
    try {
      await studentsApi.post('/action-requests/me', { type, details: details.trim(), relatedId: relatedId || undefined });
      setDetails(''); setRelatedId('');
      setMessage('Request submitted. You will receive an in-app notification when it is resolved.');
      await load(true);
      window.requestAnimationFrame(() => firstHistoryRequestRef.current?.focus());
    }
    catch (error) { setSubmitError(error.response?.data?.message || 'Unable to submit request.'); }
    finally { setBusy(false); }
  };
  const withdraw = async (request) => {
    requestConfirmation({ action: 'withdraw', itemName: `${title(request.type)} request`, successMessage: 'Request withdrawn.', onConfirm: async () => {
      setBusy(true); setMessage('');
      try { await studentsApi.patch(`/action-requests/me/${request._id}/withdraw`); setMessage('Slot-change request withdrawn. Your advisor was notified.'); await load(); }
      catch (error) { const text = error.response?.data?.message || 'Unable to withdraw request.'; setMessage(text); throw new Error(text); }
      finally { setBusy(false); }
    } });
  };
  const showPayment = async (requestId) => {
    setBusy(true); setMessage(''); setPaymentMessage('');
    try { const { data } = await studentsApi.get(`/extra-hours/${requestId}/payment-options`); setPayment(data.request); setHistory(null); setCost(null); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load payment choices.'); }
    finally { setBusy(false); }
  };
  const pay = async (method) => {
    if (!payment) return;
    setBusy(true); setMessage(''); setPaymentMessage('');
    try {
      const { data } = await studentsApi.post(`/extra-hours/${payment.id}/pay`, { method });
      if (method === 'gateway' && data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      if (method === 'gateway') {
        throw new Error('Stripe Checkout was not started. Restart the backend from the current UI/UX branch and confirm its Stripe test key is configured.');
      }
      setMessage(data.message); setPaymentMessage(''); setPayment(null); await load();
    }
    catch (error) {
      const errorMessage = error.response?.data?.message || error.message || 'Unable to complete payment.';
      setMessage(errorMessage);
      setPaymentMessage(method === 'wallet' && /insufficient/i.test(errorMessage)
        ? 'Insufficient wallet funds. Add funds to your wallet or choose the payment gateway or installment deferral.'
        : errorMessage);
      const failedRequest = error.response?.data?.request;
      if (failedRequest?.extraHours) {
        const paymentStatus = failedRequest.extraHours.paymentStatus;
        setPayment((current) => current && { ...current, paymentStatus, settlementOption: failedRequest.extraHours.settlementOption, canPay: ['Awaiting Payment Choice', 'Failed', 'Cancelled'].includes(paymentStatus), canRetryGateway: ['Failed', 'Cancelled'].includes(paymentStatus) && failedRequest.extraHours.settlementOption === 'gateway' });
      }
    }
    finally { setBusy(false); }
  };
  const defer = async () => {
    if (!payment || !nextInstallment.trim()) return;
    setBusy(true); setMessage('');
    try { const { data } = await studentsApi.post(`/extra-hours/${payment.id}/defer`, { nextInstallment: nextInstallment.trim() }); setMessage(data.message); setPayment(null); setDeferDialogOpen(false); setNextInstallment(''); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to defer the charge.'); }
    finally { setBusy(false); }
  };
  // Req 88: courses, credit hours, price per hour, subtotals and total of a Coordinator-approved request.
  const showCost = async (requestId) => {
    setBusy(true); setMessage('');
    try { const { data } = await studentsApi.get(`/extra-hours/${requestId}`); setCost(data.request); setHistory(null); setPayment(null); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load the approved cost breakdown.'); }
    finally { setBusy(false); }
  };
  const showHistory = async (requestId) => {
    setBusy(true); setMessage('');
    try { const { data } = await studentsApi.get(`/extra-hours/${requestId}/history`); setHistory(data.request); setPayment(null); setCost(null); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load extra-hours history.'); }
    finally { setBusy(false); }
  };
  const downloadSettlement = async (requestId) => {
    setBusy(true);
    try { const response = await studentsApi.get(`/extra-hours/${requestId}/settlement-document`, { responseType: 'blob' }); const url = URL.createObjectURL(response.data); const link = document.createElement('a'); link.href = url; link.download = `extra-hours-settlement-${requestId}.pdf`; link.click(); URL.revokeObjectURL(url); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to download the settlement document.'); }
    finally { setBusy(false); }
  };
  const financialTypes = ['financialReversal', 'deferredCharge'];
  const relatedExtraHours = requests.filter((request) => {
    if (request.type !== 'extraHours' || request.extraHours?.reversal) return false;
    const eligiblePayment = type === 'financialReversal'
      ? request.extraHours?.paymentStatus === 'Paid'
      : request.extraHours?.paymentStatus === 'Deferred to Next Installment';
    return eligiblePayment && !requests.some((related) => related.type === type && related.relatedId === request._id && ['requiresAction', 'approved', 'settled'].includes(related.status));
  });
  const relatedLabel = (request) => `${request.status === 'requiresAction' ? 'Pending' : title(request.status || 'request')} · ${new Date(request.createdAt).toLocaleDateString()}${request.extraHours?.amount ? ` · ${money(request.extraHours.amount)}` : ''}`;
  const eligibleExitCourses = eligibleCourses;
  const relatedOptionalExtraHours = type === 'extraHours' ? requests.filter((request) => request.type === 'extraHours' && !['rejected', 'withdrawn'].includes(request.status)) : [];
  const hideReference = ['graduationPlan', 'mandatoryCourseRemoval'].includes(type);
  const relatedDataNeeded = type === 'exitExam' || financialTypes.includes(type);
  const relatedDataUnavailable = relatedDataNeeded && (requestsLoading || Boolean(requestsError));
  const relatedSelectionRequired = type === 'exitExam' ? eligibleExitCourses.length > 0 : financialTypes.includes(type) && relatedExtraHours.length > 0;
  const relatedSelectionMissing = relatedSelectionRequired && !relatedId;
  const noRelatedRecords = !relatedDataUnavailable && ((type === 'exitExam' && eligibleExitCourses.length === 0) || (financialTypes.includes(type) && relatedExtraHours.length === 0));
  const detailsValid = details.trim().length >= 10;
  const canSubmit = detailsValid && !busy && !relatedDataUnavailable && !relatedSelectionMissing && !(type === 'exitExam' && eligibleExitCourses.length === 0) && !(financialTypes.includes(type) && relatedExtraHours.length === 0);
  const submitGuidance = busy ? 'Submitting your request…' : relatedDataUnavailable ? requestsLoading ? 'Loading available courses and requests…' : 'Retry request history before submitting this request.' : !detailsValid ? `Enter at least 10 characters of details (${details.trim().length}/10).` : type === 'exitExam' && eligibleCourses.length === 0 ? 'An exit exam requires a completed course from your transcript.' : financialTypes.includes(type) && relatedExtraHours.length === 0 ? 'No eligible extra-hours requests are available for this request type.' : relatedSelectionMissing ? type === 'exitExam' ? 'Choose a completed course to continue.' : 'Choose an eligible extra-hours request to continue.' : '';
  const typeGuidance = ({ extraHours: 'Request approval for additional credit hours.', deferredCharge: 'Explain why the extra-hours charge should be cancelled.', financialReversal: 'Explain the extra-hours payment you want reviewed.', exitExam: 'Select a completed course and explain your exit exam request.', mandatoryCourseRemoval: 'Explain why the mandatory course should be removed.', graduationPlan: 'Describe the graduation plan support you need.' })[type] || 'Choose the request type that best matches your need.';
  const visibleRequests = requests.filter((request) => {
    if (historyFilter === 'open') return request.status === 'requiresAction';
    if (historyFilter === 'approved') return ['approved', 'settled', 'completed'].includes(request.status);
    if (historyFilter === 'rejected') return request.status === 'rejected';
    return true;
  });
  return <section className={`admin-workspace student-services-page${embedded ? ' student-services-embedded' : ''}`}>{!embedded && <div className="admin-heading"><div><span className="admin-eyebrow">STUDENT PORTAL</span><h2>Service requests</h2></div></div>}
    {message && <div className="admin-message" role="status">{message}</div>}
    <form className="admin-card admin-form student-service-form-card" onSubmit={submit}>
      <div className="student-service-card-heading"><div><h3>Submit a request</h3></div></div>
      <div className="admin-form-grid student-service-form-grid">
        <label className="admin-field">Request type<select value={type} onChange={(event) => { setType(event.target.value); setRelatedId(''); }}>{types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><small className="student-service-type-guidance">{typeGuidance}</small></label>
        {type === 'exitExam' ? eligibleCourses.length > 0 ? <label className="admin-field">Completed course <span className="field-required">Required</span><select required value={relatedId} onChange={(event) => setRelatedId(event.target.value)}><option value="">Select a completed course</option>{eligibleCourses.map((course) => <option key={course.code} value={course.code}>{course.code} · {course.name}</option>)}</select></label> : <p className="admin-hint student-service-hint">No completed courses are available for an exit-exam request. Check your academic record or contact your advisor.</p> : financialTypes.includes(type) && relatedExtraHours.length > 0 ? <label className="admin-field">Eligible extra-hours request <span className="field-required">Required</span><select required value={relatedId} onChange={(event) => setRelatedId(event.target.value)}><option value="">Select an eligible request</option>{relatedExtraHours.map((request) => <option key={request._id} value={request._id}>{relatedLabel(request)}</option>)}</select></label> : type === 'extraHours' && relatedOptionalExtraHours.length > 0 ? <label className="admin-field">Related extra-hours request <span className="field-optional">Optional</span><select value={relatedId} onChange={(event) => setRelatedId(event.target.value)}><option value="">No related request</option>{relatedOptionalExtraHours.map((request) => <option key={request._id} value={request._id}>{relatedLabel(request)}</option>)}</select></label> : !hideReference ? <label className="admin-field"><span className="student-service-field-label">Reference <span className="field-optional">Optional</span></span><TextInput value={relatedId} onChange={(event) => setRelatedId(event.target.value)} placeholder="Add an optional reference" /></label> : null}
        {noRelatedRecords && <p className="admin-hint student-service-hint">{type === 'exitExam' ? 'No completed courses were found on your transcript. A course selection is required for an exit-exam request.' : 'No eligible related requests were found. A reference is optional, but an eligible extra-hours request is required to submit this type.'}</p>}
        <label className="admin-field student-service-details">Details <span className="field-required">Required · at least 10 characters</span><textarea rows="4" minLength={10} maxLength={3000} required value={details} onChange={(event) => setDetails(event.target.value)} aria-describedby="student-request-details-count" placeholder={['financialReversal', 'deferredCharge'].includes(type) ? 'Explain the extra-hours payment or charge you want reviewed.' : type === 'exitExam' ? 'Explain why you are requesting an exit exam.' : type === 'extraHours' ? 'Explain why you need additional credit hours.' : 'Describe the support you need.'} /><small id="student-request-details-count">{details.length}/3000 characters · {Math.max(0, 10 - details.trim().length)} more needed</small></label>
      </div>
      {submitError && <div className="admin-message" role="alert">{submitError}</div>}
      <div className="student-service-submit-row">{message && <small role="status">{message}</small>}{submitGuidance && <small role="status">{submitGuidance}</small>}<button className="admin-primary" disabled={!canSubmit} title={!canSubmit ? submitGuidance : undefined}>{busy ? 'Submitting…' : 'Submit request'}</button></div>
    </form>
    <section className="admin-card student-service-history-card"><div className="student-service-card-heading"><div><h3>Request history{requests.length ? ` (${requests.length})` : ''}</h3></div>{requests.length > 5 && <label className="admin-field student-service-history-filter">Filter history<select value={historyFilter} onChange={(event) => setHistoryFilter(event.target.value)}><option value="all">All</option><option value="open">Open</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>}</div>
      <div className="student-service-request-list"><AsyncState loading={requestsLoading} error={requestsError} onRetry={() => load(true)} isEmpty={!requests.length} loadingText="Loading your requests…" emptyText="No requests yet. Use the form above to submit your first request.">{visibleRequests.map((request, index) => {
        const courseLabel = request.type === 'exitExam' ? request.exitExam?.courseCode || request.relatedId : '';
        const responder = request.decidedByName ? ` · ${request.decidedByName}${request.decidedByRole ? ` (${request.decidedByRole})` : ''}` : '';
        return <article ref={index === 0 ? firstHistoryRequestRef : undefined} tabIndex={index === 0 ? -1 : undefined} className="student-service-request-card" key={request._id}>
        <div className="student-service-request-card-main"><div><div className="student-service-request-title"><strong>{title(request.type)}{courseLabel ? ` · ${courseLabel}` : ''}</strong><span className={`student-service-status status-${String(request.status || '').replace(/[^a-z]/gi, '').toLowerCase()}`}><span aria-hidden="true">{statusIcon(request.status)}</span> {requestStatus(request.status)}</span></div><small title={formatRequestDate(request.createdAt, true)}>Submitted {formatRequestDate(request.createdAt)} · {relativeRequestDate(request.createdAt)}</small>{request.decisionNote && <div className="student-service-latest-response"><p className="student-service-response-preview">{request.decisionNote}</p><details><summary>Read full response{responder}</summary><p>{request.decisionNote}</p></details></div>}</div></div>
        <div className="student-service-request-card-actions"><button type="button" className="admin-secondary" onClick={() => setSelectedRequest(request)}>Request details</button>{request.type === 'slotChange' && request.status === 'requiresAction' && <button type="button" className="admin-secondary request-withdraw-action" disabled={busy} onClick={() => withdraw(request)}>Withdraw</button>}{request.type === 'extraHours' && <><button type="button" className="admin-secondary" disabled={busy} onClick={() => showHistory(request._id)}>History</button>{['approved', 'settled'].includes(request.status) && <button type="button" className="admin-secondary" disabled={busy} onClick={() => showCost(request._id)}>Cost breakdown</button>}{request.status === 'approved' && <button type="button" className="admin-primary" disabled={busy} onClick={() => showPayment(request._id)}>Settle</button>}</>}</div>
      </article>;
      })}{!visibleRequests.length && requests.length > 0 && <p className="async-state-message">No requests match this status filter.</p>}</AsyncState></div>
    </section>
    {selectedRequest && <div className="student-service-modal-overlay" role="presentation" onClick={() => setSelectedRequest(null)}><section ref={activeDialogKey === 'request' ? serviceDialogRef : undefined} tabIndex={-1} className="admin-card student-service-modal" role="dialog" aria-modal="true" aria-labelledby="service-request-detail-title" onClick={(event) => event.stopPropagation()}><header className="student-service-modal-heading"><div><span className="admin-eyebrow">REQUEST DETAILS</span><h3 id="service-request-detail-title">{title(selectedRequest.type)}</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close request details" onClick={() => setSelectedRequest(null)}>×</button></header><dl className="student-service-detail-grid"><div><dt>Request ID</dt><dd>{selectedRequest._id}</dd></div><div><dt>Status</dt><dd>{selectedRequest.status === 'requiresAction' ? 'Pending Coordinator response' : selectedRequest.status}</dd></div><div><dt>Course / reference</dt><dd>{selectedRequest.type === 'exitExam' ? selectedRequest.exitExam?.courseCode || selectedRequest.relatedId || '—' : selectedRequest.relatedId || '—'}</dd></div><div><dt>Submitted</dt><dd>{new Date(selectedRequest.createdAt).toLocaleString()}</dd></div><div className="student-service-detail-description"><dt>Your description</dt><dd>{selectedRequest.details || 'No description was recorded for this request.'}</dd></div><div><dt>Coordinator response</dt><dd>{selectedRequest.decisionNote || 'No response yet'}</dd></div><div><dt>Responded by</dt><dd>{selectedRequest.decidedByName ? `${selectedRequest.decidedByName}${selectedRequest.decidedByRole ? ` · ${selectedRequest.decidedByRole}` : ''}` : '—'}</dd></div></dl></section></div>}
    {cost && <div className="student-service-modal-overlay" role="presentation" onClick={() => setCost(null)}><section ref={activeDialogKey === 'cost' ? serviceDialogRef : undefined} tabIndex={-1} className="admin-card student-service-modal" role="dialog" aria-modal="true" aria-labelledby="service-cost-title" onClick={(event) => event.stopPropagation()}><header className="student-service-modal-heading"><div><span className="admin-eyebrow">COST BREAKDOWN</span><h3 id="service-cost-title">Approved extra-hours request</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close cost breakdown" onClick={() => setCost(null)}>×</button></header><p>Approved by {cost.approvedBy || 'the Coordinator'}{cost.approvedAt ? ` on ${new Date(cost.approvedAt).toLocaleString()}` : ''} for {cost.approvedHours} additional hours.{cost.coordinatorNote ? ` Note: ${cost.coordinatorNote}` : ''}</p><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Course</th><th>Credit hours</th><th>Price per hour</th><th>Subtotal</th></tr></thead><tbody>{cost.items.map((item) => <tr key={item.courseCode}><td>{item.courseCode}{item.courseName ? ` · ${item.courseName}` : ''}<br /><small>{item.costType}</small></td><td>{item.creditHours}</td><td>{money(item.pricePerHour)}</td><td>{money(item.subtotal)}</td></tr>)}<tr><td><strong>Total</strong></td><td><strong>{cost.totalHours}</strong></td><td></td><td><strong>{money(cost.totalCost)}</strong></td></tr></tbody></table></div><p>Settlement status: {cost.paymentStatus}. {cost.hoursActive ? 'These hours and courses are active.' : 'These hours and courses become active only after you pay or defer the charge.'}</p><div className="directory-actions">{cost.canSettle && <button className="admin-primary" disabled={busy} onClick={() => showPayment(cost.id)}>Settle now</button>}<button type="button" className="admin-secondary" onClick={() => setCost(null)}>Close</button></div></section></div>}
    {payment && <div className="student-service-modal-overlay" role="presentation" onClick={() => !busy && setPayment(null)}><section ref={activeDialogKey === 'payment' ? serviceDialogRef : undefined} tabIndex={-1} className="admin-card student-service-modal" role="dialog" aria-modal="true" aria-labelledby="service-payment-title" onClick={(event) => event.stopPropagation()}><header className="student-service-modal-heading"><div><span className="admin-eyebrow">PAYMENT</span><h3 id="service-payment-title">Settle approved extra hours</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close payment choices" disabled={busy} onClick={() => setPayment(null)}>×</button></header><p><strong>Amount due:</strong> EGP {Number(payment.amount).toFixed(2)}</p><p>Choose wallet or pay securely through Stripe Checkout in test mode, or add the charge to your next university installment. The portal does not collect card details.</p>{paymentMessage && <div className={`admin-message${paymentMessage.startsWith('Insufficient wallet funds') ? ' insufficient-funds' : ''}`} role="alert">{paymentMessage}</div>}<div className="directory-actions"><button className="admin-primary" disabled={busy || !payment.canPay} onClick={() => pay('wallet')}>Pay with wallet</button><button className="admin-primary" disabled={busy || !payment.canPay} onClick={() => pay('gateway')}>Pay with Stripe</button><button className="admin-secondary" disabled={busy || !payment.canPay} onClick={() => setDeferDialogOpen(true)}>Defer to next installment</button>{payment.canRetryGateway && <button className="admin-secondary" disabled={busy} onClick={() => pay('gateway')}>Retry with Stripe</button>}</div><p>Current payment status: {payment.paymentStatus}</p></section></div>}
    {history && <div className="student-service-modal-overlay" role="presentation" onClick={() => setHistory(null)}><section ref={activeDialogKey === 'history' ? serviceDialogRef : undefined} tabIndex={-1} className="admin-card student-service-modal" role="dialog" aria-modal="true" aria-labelledby="service-history-title" onClick={(event) => event.stopPropagation()}><header className="student-service-modal-heading"><div><span className="admin-eyebrow">PAYMENT HISTORY</span><h3 id="service-history-title">Extra-hours request history</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close payment history" onClick={() => setHistory(null)}>×</button></header><p>Request ID: {history.id}</p><p>Decision: {history.decision} · Settlement option: {history.settlementOption || 'Not selected'} · Settlement status: {history.paymentStatus || 'Not yet available'}</p>{history.nextInstallment && <p>Due with: {history.nextInstallment}</p>}{history.transactionReference && <p>Reference: {history.transactionReference}</p>}{['Paid', 'Deferred to Next Installment'].includes(history.paymentStatus) && <button className="admin-primary" disabled={busy} onClick={() => downloadSettlement(history.id)}>Download {history.paymentStatus === 'Paid' ? 'payment receipt' : 'deferred-payment confirmation'}</button>}<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Status</th><th>Date</th><th>Reference</th><th>Note</th></tr></thead><tbody>{history.history.map((item, index) => <tr key={`${item.status}-${item.at}-${index}`}><td>{item.status}</td><td>{new Date(item.at).toLocaleString()}</td><td>{item.reference || '—'}</td><td>{item.note || '—'}</td></tr>)}</tbody></table></div></section></div>}
    {deferDialogOpen && <div className="student-service-modal-overlay" role="presentation" onClick={() => !busy && setDeferDialogOpen(false)}><section ref={activeDialogKey === 'defer' ? serviceDialogRef : undefined} tabIndex={-1} className="admin-card student-service-modal student-service-defer-modal" role="dialog" aria-modal="true" aria-labelledby="defer-installment-title" onClick={(event) => event.stopPropagation()}><header className="student-service-modal-heading"><div><span className="admin-eyebrow">PAYMENT OPTION</span><h3 id="defer-installment-title">Defer to an installment</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close installment form" disabled={busy} onClick={() => setDeferDialogOpen(false)}>×</button></header><label className="admin-field">Upcoming university installment<input value={nextInstallment} onChange={(event) => setNextInstallment(event.target.value)} maxLength={120} required placeholder="e.g. Next university installment" /></label><div className="directory-actions"><button type="button" className="admin-secondary" disabled={busy} onClick={() => setDeferDialogOpen(false)}>Cancel</button><button type="button" className="admin-primary" disabled={busy || !nextInstallment.trim()} onClick={defer}>{busy ? 'Saving…' : 'Confirm deferral'}</button></div></section></div>}
  </section>;
}
