import React, { useCallback, useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';

// A plain text box (written with createElement so this file can be shared as text in chat).
const TextInput = (props) => React.createElement('input', props);

const typesFor = (role) => [
  ...(role === 'advisingStudent' ? [['extraHours', 'Extra hours'], ['deferredCharge', 'Cancel deferred extra-hours charge']] : []),
  ['graduationPlan', 'Graduation plan'], ['exitExam', 'Exit exam'], ['mandatoryCourseRemoval', 'Mandatory-course removal'], ...(role === 'advisingStudent' ? [['financialReversal', 'Request extra-hours refund']] : [])
];
const money = (value) => `EGP ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const title = (type) => type.replaceAll(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());

export default function StudentRequests({ user }) {
  const { requestConfirmation } = useConfirmation();
  const types = typesFor(user.role);
  const [type, setType] = useState(types[0][0]);
  const [details, setDetails] = useState('');
  const [relatedId, setRelatedId] = useState('');
  const [requests, setRequests] = useState([]);
  const [eligibleCourses, setEligibleCourses] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [payment, setPayment] = useState(null);
  const [paymentMessage, setPaymentMessage] = useState('');
  const [history, setHistory] = useState(null);
  const [cost, setCost] = useState(null); // Req 88
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [deferDialogOpen, setDeferDialogOpen] = useState(false);
  const [nextInstallment, setNextInstallment] = useState('');
  const load = useCallback(async () => {
    try { const { data } = await studentsApi.get('/action-requests/me'); setRequests(data.requests || []); setEligibleCourses(data.eligibleCourses || []); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load your requests.'); }
  }, []);
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 15000);
    return () => window.clearInterval(timer);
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
    event.preventDefault(); setBusy(true); setMessage('');
    try { await studentsApi.post('/action-requests/me', { type, details, relatedId }); setDetails(''); setRelatedId(''); setMessage('Request submitted. You will receive an in-app notification when it is resolved.'); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to submit request.'); }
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
  const pay = async (method, gatewayOutcome = 'success') => {
    if (!payment) return;
    setBusy(true); setMessage(''); setPaymentMessage('');
    try { const { data } = await studentsApi.post(`/extra-hours/${payment.id}/pay`, { method, gatewayOutcome }); setMessage(data.message); setPaymentMessage(''); setPayment(null); await load(); }
    catch (error) {
      const errorMessage = error.response?.data?.message || 'Unable to complete payment.';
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
  return <section className="admin-workspace student-services-page"><div className="admin-heading"><div><span className="admin-eyebrow">STUDENT SERVICES</span><h2>Service requests</h2><p>Submit a student service request and follow its system-recorded status and decision.</p></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <form className="admin-card admin-form student-service-form-card" onSubmit={submit}>
      <div className="student-service-card-heading"><div><span className="admin-eyebrow">NEW</span><h3>Submit a request</h3><p>Choose a request type and provide the details needed for review.</p></div></div>
      <div className="admin-form-grid student-service-form-grid">
        <label className="admin-field">Request type<select value={type} onChange={(event) => { setType(event.target.value); setRelatedId(''); }}>{types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {type === 'exitExam' ? <label className="admin-field">Completed course<select required value={relatedId} onChange={(event) => setRelatedId(event.target.value)}><option value="">Select a completed course</option>{eligibleCourses.map((course) => <option key={course.code} value={course.code}>{course.code} · {course.name}</option>)}</select></label> : ['financialReversal', 'deferredCharge'].includes(type) ? <label className="admin-field">Extra-hours request ID<TextInput required value={relatedId} onChange={(event) => setRelatedId(event.target.value)} placeholder="Paste the request ID from its history" /></label> : <label className="admin-field"><span className="student-service-field-label">Related payment/request ID <span className="field-optional">Optional</span></span><TextInput value={relatedId} onChange={(event) => setRelatedId(event.target.value)} placeholder="Enter an ID if this request refers to one" /></label>}
        {type === 'exitExam' && eligibleCourses.length === 0 && <p className="admin-hint student-service-hint">No completed courses were found on your transcript, so an exit-exam request cannot be submitted.</p>}
        <label className="admin-field student-service-details">Details<textarea rows="4" value={details} onChange={(event) => setDetails(event.target.value)} placeholder={['financialReversal', 'deferredCharge'].includes(type) ? 'Explain why the extra-hours request was cancelled.' : type === 'exitExam' ? 'Explain why you are requesting an exit exam.' : 'Describe your request'} /></label>
      </div>
      <div className="student-service-submit-row"><small>Requests appear in your history after submission.</small><button className="admin-primary" disabled={busy || !details.trim() || (['financialReversal', 'deferredCharge'].includes(type) && !relatedId) || (type === 'exitExam' && (!relatedId || !eligibleCourses.length))}>{busy ? 'Submitting…' : 'Submit request'}</button></div>
    </form>
    <section className="admin-card student-service-history-card"><div className="student-service-card-heading"><div><span className="admin-eyebrow">TRACKING</span><h3>Request history</h3><p>View the status and latest response for each request.</p></div><span className="student-service-count">{requests.length} {requests.length === 1 ? 'request' : 'requests'}</span></div>
      <div className="student-service-request-list">{requests.map((request) => <article className="student-service-request-card" key={request._id}>
        <div className="student-service-request-card-main"><div><strong>{title(request.type)}</strong><span>{request.type === 'exitExam' ? request.exitExam?.courseCode || request.relatedId || 'No course selected' : request.relatedId || 'No related ID'}</span><small>Submitted {new Date(request.createdAt).toLocaleString()}</small></div><span className={`student-service-status status-${String(request.status || '').replace(/[^a-z]/gi, '').toLowerCase()}`}>{request.status === 'requiresAction' ? 'Pending Coordinator response' : request.status}</span></div>
        <div className="student-service-request-card-actions"><button type="button" className="admin-secondary" onClick={() => setSelectedRequest(request)}>View details</button>{request.type === 'slotChange' && request.status === 'requiresAction' && <button type="button" className="admin-secondary" disabled={busy} onClick={() => withdraw(request)}>Withdraw</button>}{request.type === 'extraHours' && <><button type="button" className="admin-secondary" disabled={busy} onClick={() => showHistory(request._id)}>History</button>{['approved', 'settled'].includes(request.status) && <button type="button" className="admin-secondary" disabled={busy} onClick={() => showCost(request._id)}>Cost breakdown</button>}{request.status === 'approved' && <button type="button" className="admin-primary" disabled={busy} onClick={() => showPayment(request._id)}>Settle</button>}</>}</div>
      </article>)}{!requests.length && <div className="student-service-empty-state">No service requests yet. Use the form above to submit your first request.</div>}</div>
    </section>
    {selectedRequest && <div className="student-service-modal-overlay" role="presentation" onClick={() => setSelectedRequest(null)}><section className="admin-card student-service-modal" role="dialog" aria-modal="true" aria-labelledby="service-request-detail-title" onClick={(event) => event.stopPropagation()}><header className="student-service-modal-heading"><div><span className="admin-eyebrow">REQUEST DETAILS</span><h3 id="service-request-detail-title">{title(selectedRequest.type)}</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close request details" onClick={() => setSelectedRequest(null)}>×</button></header><dl className="student-service-detail-grid"><div><dt>Request ID</dt><dd>{selectedRequest._id}</dd></div><div><dt>Status</dt><dd>{selectedRequest.status === 'requiresAction' ? 'Pending Coordinator response' : selectedRequest.status}</dd></div><div><dt>Course / reference</dt><dd>{selectedRequest.type === 'exitExam' ? selectedRequest.exitExam?.courseCode || selectedRequest.relatedId || '—' : selectedRequest.relatedId || '—'}</dd></div><div><dt>Submitted</dt><dd>{new Date(selectedRequest.createdAt).toLocaleString()}</dd></div><div><dt>Coordinator response</dt><dd>{selectedRequest.decisionNote || 'No response yet'}</dd></div><div><dt>Responded by</dt><dd>{selectedRequest.decidedByName ? `${selectedRequest.decidedByName}${selectedRequest.decidedByRole ? ` · ${selectedRequest.decidedByRole}` : ''}` : '—'}</dd></div></dl></section></div>}
    {cost && <div className="student-service-modal-overlay" role="presentation" onClick={() => setCost(null)}><section className="admin-card student-service-modal" role="dialog" aria-modal="true" aria-labelledby="service-cost-title" onClick={(event) => event.stopPropagation()}><header className="student-service-modal-heading"><div><span className="admin-eyebrow">COST BREAKDOWN</span><h3 id="service-cost-title">Approved extra-hours request</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close cost breakdown" onClick={() => setCost(null)}>×</button></header><p>Approved by {cost.approvedBy || 'the Coordinator'}{cost.approvedAt ? ` on ${new Date(cost.approvedAt).toLocaleString()}` : ''} for {cost.approvedHours} additional hours.{cost.coordinatorNote ? ` Note: ${cost.coordinatorNote}` : ''}</p><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Course</th><th>Credit hours</th><th>Price per hour</th><th>Subtotal</th></tr></thead><tbody>{cost.items.map((item) => <tr key={item.courseCode}><td>{item.courseCode}{item.courseName ? ` · ${item.courseName}` : ''}<br /><small>{item.costType}</small></td><td>{item.creditHours}</td><td>{money(item.pricePerHour)}</td><td>{money(item.subtotal)}</td></tr>)}<tr><td><strong>Total</strong></td><td><strong>{cost.totalHours}</strong></td><td></td><td><strong>{money(cost.totalCost)}</strong></td></tr></tbody></table></div><p>Settlement status: {cost.paymentStatus}. {cost.hoursActive ? 'These hours and courses are active.' : 'These hours and courses become active only after you pay or defer the charge.'}</p><div className="directory-actions">{cost.canSettle && <button className="admin-primary" disabled={busy} onClick={() => showPayment(cost.id)}>Settle now</button>}<button type="button" className="admin-secondary" onClick={() => setCost(null)}>Close</button></div></section></div>}
    {payment && <div className="student-service-modal-overlay" role="presentation" onClick={() => !busy && setPayment(null)}><section className="admin-card student-service-modal" role="dialog" aria-modal="true" aria-labelledby="service-payment-title" onClick={(event) => event.stopPropagation()}><header className="student-service-modal-heading"><div><span className="admin-eyebrow">PAYMENT</span><h3 id="service-payment-title">Settle approved extra hours</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close payment choices" disabled={busy} onClick={() => setPayment(null)}>×</button></header><p><strong>Amount due:</strong> EGP {Number(payment.amount).toFixed(2)}</p><p>Choose wallet or the sandbox gateway to pay now, or add the charge to your next university installment.</p>{paymentMessage && <div className={`admin-message${paymentMessage.startsWith('Insufficient wallet funds') ? ' insufficient-funds' : ''}`} role="alert">{paymentMessage}</div>}<div className="directory-actions"><button className="admin-primary" disabled={busy || !payment.canPay} onClick={() => pay('wallet')}>Pay with wallet</button><button className="admin-primary" disabled={busy || !payment.canPay} onClick={() => pay('gateway')}>Pay with gateway</button><button className="admin-secondary" disabled={busy || !payment.canPay} onClick={() => setDeferDialogOpen(true)}>Defer to next installment</button>{payment.canRetryGateway && <button className="admin-secondary" disabled={busy} onClick={() => pay('gateway')}>Retry gateway payment</button>}</div><p>Current payment status: {payment.paymentStatus}</p></section></div>}
    {history && <div className="student-service-modal-overlay" role="presentation" onClick={() => setHistory(null)}><section className="admin-card student-service-modal" role="dialog" aria-modal="true" aria-labelledby="service-history-title" onClick={(event) => event.stopPropagation()}><header className="student-service-modal-heading"><div><span className="admin-eyebrow">PAYMENT HISTORY</span><h3 id="service-history-title">Extra-hours request history</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close payment history" onClick={() => setHistory(null)}>×</button></header><p>Request ID: {history.id}</p><p>Decision: {history.decision} · Settlement option: {history.settlementOption || 'Not selected'} · Settlement status: {history.paymentStatus || 'Not yet available'}</p>{history.nextInstallment && <p>Due with: {history.nextInstallment}</p>}{history.transactionReference && <p>Reference: {history.transactionReference}</p>}{['Paid', 'Deferred to Next Installment'].includes(history.paymentStatus) && <button className="admin-primary" disabled={busy} onClick={() => downloadSettlement(history.id)}>Download {history.paymentStatus === 'Paid' ? 'payment receipt' : 'deferred-payment confirmation'}</button>}<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Status</th><th>Date</th><th>Reference</th><th>Note</th></tr></thead><tbody>{history.history.map((item, index) => <tr key={`${item.status}-${item.at}-${index}`}><td>{item.status}</td><td>{new Date(item.at).toLocaleString()}</td><td>{item.reference || '—'}</td><td>{item.note || '—'}</td></tr>)}</tbody></table></div></section></div>}
    {deferDialogOpen && <div className="student-service-modal-overlay" role="presentation" onClick={() => !busy && setDeferDialogOpen(false)}><section className="admin-card student-service-modal student-service-defer-modal" role="dialog" aria-modal="true" aria-labelledby="defer-installment-title" onClick={(event) => event.stopPropagation()}><header className="student-service-modal-heading"><div><span className="admin-eyebrow">PAYMENT OPTION</span><h3 id="defer-installment-title">Defer to an installment</h3></div><button type="button" className="slot-change-modal-close" aria-label="Close installment form" disabled={busy} onClick={() => setDeferDialogOpen(false)}>×</button></header><label className="admin-field">Upcoming university installment<input value={nextInstallment} onChange={(event) => setNextInstallment(event.target.value)} maxLength={120} required placeholder="e.g. Next university installment" /></label><div className="directory-actions"><button type="button" className="admin-secondary" disabled={busy} onClick={() => setDeferDialogOpen(false)}>Cancel</button><button type="button" className="admin-primary" disabled={busy || !nextInstallment.trim()} onClick={defer}>{busy ? 'Saving…' : 'Confirm deferral'}</button></div></section></div>}
  </section>;
}
