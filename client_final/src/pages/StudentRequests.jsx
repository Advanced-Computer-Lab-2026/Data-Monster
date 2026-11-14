import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  const costPanelRef = useRef(null);
  const paymentPanelRef = useRef(null);
  const historyPanelRef = useRef(null);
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
    if (cost) costPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [cost]);
  useEffect(() => {
    if (payment) paymentPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [payment]);
  useEffect(() => {
    if (history) historyPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [history]);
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
    if (!payment) return;
    const nextInstallment = window.prompt('Which upcoming university installment should carry this charge?', 'Next university installment');
    if (!nextInstallment) return;
    setBusy(true); setMessage('');
    try { const { data } = await studentsApi.post(`/extra-hours/${payment.id}/defer`, { nextInstallment }); setMessage(data.message); setPayment(null); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to defer the charge.'); }
    finally { setBusy(false); }
  };
  // Req 88: courses, credit hours, price per hour, subtotals and total of a Coordinator-approved request.
  const showCost = async (requestId) => {
    setBusy(true); setMessage('');
    try { const { data } = await studentsApi.get(`/extra-hours/${requestId}`); setCost(data.request); setHistory(null); }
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
    <section className="admin-card student-service-history-card"><div className="student-service-card-heading"><div><span className="admin-eyebrow">TRACKING</span><h3>Request history</h3><p>Exit-exam requests show the Coordinator’s latest status and response. This list refreshes automatically.</p></div><span className="student-service-count">{requests.length} {requests.length === 1 ? 'request' : 'requests'}</span></div>
      <div className="admin-table-wrap student-service-table-wrap"><table className="admin-table student-service-table"><thead><tr><th>Request</th><th>Course / reference</th><th>Submitted</th><th>Status</th><th>Coordinator response</th><th>Responded by</th><th>Action</th></tr></thead><tbody>{requests.map((request) => <tr key={request._id}>
        <td data-label="Request"><strong>{title(request.type)}</strong><small className="student-service-request-id">{request._id}</small></td>
        <td data-label="Course / reference">{request.type === 'exitExam' ? request.exitExam?.courseCode || request.relatedId || '—' : request.relatedId || '—'}</td>
        <td data-label="Submitted">{new Date(request.createdAt).toLocaleString()}</td>
        <td data-label="Status"><span className={`student-service-status status-${String(request.status || '').replace(/[^a-z]/gi, '').toLowerCase()}`}>{request.status === 'requiresAction' ? 'Pending Coordinator response' : request.status}</span></td>
        <td data-label="Coordinator response">{request.decisionNote || '—'}</td>
        <td data-label="Responded by">{request.decidedByName ? `${request.decidedByName}${request.decidedByRole ? ` · ${request.decidedByRole}` : ''}` : '—'}</td>
        <td data-label="Action">{request.type === 'slotChange' && request.status === 'requiresAction' ? <button className="admin-secondary" disabled={busy} onClick={() => withdraw(request)}>Withdraw</button> : request.type === 'extraHours' ? <span className="student-service-actions"><button className="admin-secondary" disabled={busy} onClick={() => showHistory(request._id)}>History</button>{['approved', 'settled'].includes(request.status) && <button className="admin-secondary" disabled={busy} onClick={() => showCost(request._id)}>Cost breakdown</button>}{request.status === 'approved' && <button className="admin-primary" disabled={busy} onClick={() => showPayment(request._id)}>Settle</button>}</span> : '—'}</td>
      </tr>)}{!requests.length && <tr className="student-service-empty"><td colSpan="7">No service requests yet. Use the form above to submit your first request.</td></tr>}</tbody></table></div>
    </section>
    {cost && <section ref={costPanelRef} className="admin-card"><h3>Approved extra-hours request</h3><p>Approved by {cost.approvedBy || 'the Coordinator'}{cost.approvedAt ? ` on ${new Date(cost.approvedAt).toLocaleString()}` : ''} for {cost.approvedHours} additional hours.{cost.coordinatorNote ? ` Note: ${cost.coordinatorNote}` : ''}</p><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Course</th><th>Credit hours</th><th>Price per hour</th><th>Subtotal</th></tr></thead><tbody>{cost.items.map((item) => <tr key={item.courseCode}><td>{item.courseCode}{item.courseName ? ` · ${item.courseName}` : ''}<br /><small>{item.costType}</small></td><td>{item.creditHours}</td><td>{money(item.pricePerHour)}</td><td>{money(item.subtotal)}</td></tr>)}<tr><td><strong>Total</strong></td><td><strong>{cost.totalHours}</strong></td><td></td><td><strong>{money(cost.totalCost)}</strong></td></tr></tbody></table></div><p>Settlement status: {cost.paymentStatus}. {cost.hoursActive ? 'These hours and courses are active.' : 'These hours and courses become active only after you pay or defer the charge.'}</p><div className="directory-actions">{cost.canSettle && <button className="admin-primary" disabled={busy} onClick={() => showPayment(cost.id)}>Settle now</button>}<button className="admin-secondary" onClick={() => setCost(null)}>Close</button></div></section>}
    {payment && <section ref={paymentPanelRef} className="admin-card"><h3>Settle approved extra hours</h3><p><strong>Amount due:</strong> EGP {Number(payment.amount).toFixed(2)}</p><p>Choose wallet or the sandbox gateway to pay now, or add the charge to your next university installment. Card information is never collected by this portal.</p>{paymentMessage && <div className={`admin-message${paymentMessage.startsWith('Insufficient wallet funds') ? ' insufficient-funds' : ''}`} role="alert">{paymentMessage}</div>}<div className="directory-actions"><button className="admin-primary" disabled={busy || !payment.canPay} onClick={() => pay('wallet')}>Pay with wallet</button><button className="admin-primary" disabled={busy || !payment.canPay} onClick={() => pay('gateway')}>Pay with gateway</button><button className="admin-secondary" disabled={busy || !payment.canPay} onClick={defer}>Defer to next installment</button>{payment.canRetryGateway && <button className="admin-secondary" disabled={busy} onClick={() => pay('gateway')}>Retry gateway payment</button>}</div><p>Current payment status: {payment.paymentStatus}</p></section>}
    {history && <section className="admin-card"><h3 ref={historyPanelRef}>Extra-hours request history</h3><p>Request ID: {history.id}</p><p>Decision: {history.decision} · Settlement option: {history.settlementOption || 'Not selected'} · Settlement status: {history.paymentStatus || 'Not yet available'}</p>{history.nextInstallment && <p>Due with: {history.nextInstallment}</p>}{history.transactionReference && <p>Reference: {history.transactionReference}</p>}{['Paid', 'Deferred to Next Installment'].includes(history.paymentStatus) && <button className="admin-primary" disabled={busy} onClick={() => downloadSettlement(history.id)}>Download {history.paymentStatus === 'Paid' ? 'payment receipt' : 'deferred-payment confirmation'}</button>}<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Status</th><th>Date</th><th>Reference</th><th>Note</th></tr></thead><tbody>{history.history.map((item, index) => <tr key={`${item.status}-${item.at}-${index}`}><td>{item.status}</td><td>{new Date(item.at).toLocaleString()}</td><td>{item.reference || '—'}</td><td>{item.note || '—'}</td></tr>)}</tbody></table></div></section>}
  </section>;
}
