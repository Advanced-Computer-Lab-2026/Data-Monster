import React, { useCallback, useEffect, useState } from 'react';
import { coordinatorApi } from '../services/api.js';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';

const initial = { search: '', advisor: '', decision: '', settlementOption: '', settlementStatus: '' };
const display = (value) => value || '—';
const money = (value) => `EGP ${Number(value || 0).toLocaleString()}`;
const when = (value) => value ? new Date(value).toLocaleString() : '—';
const optionLabels = { wallet: 'Wallet', gateway: 'Payment gateway', deferred: 'Deferred to next installment' };

export default function ExtraHoursRequests() {
  const [filters, setFilters] = useState(initial);
  const [draftFilters, setDraftFilters] = useState(initial);
  const [requests, setRequests] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState('');
  const [details, setDetails] = useState(null);
  // Req 87: approve / reject with a response note.
  const [decision, setDecision] = useState(null);
  const [responseNote, setResponseNote] = useState('');
  const [busyId, setBusyId] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
      const { data } = await coordinatorApi.get('/extra-hours-requests', { params });
      setRequests(data.requests || []); setAdvisors(data.advisors || []); setMessage('');
    } catch (error) { setRequests([]); setMessage(error.response?.data?.message || 'Unable to load extra-hours requests.'); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => { const timer = window.setTimeout(load, filters.search.trim() ? 250 : 0); return () => window.clearTimeout(timer); }, [load, filters.search]);
  const update = (key, value) => setDraftFilters((current) => ({ ...current, [key]: value }));
  const clearFilters = () => { setDraftFilters(initial); setFilters(initial); };
  const activeFilterItems = Object.entries(filters).filter(([, value]) => value).map(([key, value]) => ({ key, label: ({ search: 'Student ID', advisor: 'Advisor', decision: 'Decision', settlementOption: 'Settlement method', settlementStatus: 'Settlement status' })[key], value: key === 'advisor' ? (advisors.find((item) => item.email === value)?.name || value) : value, onRemove: () => { const next = { ...filters, [key]: '' }; setFilters(next); setDraftFilters(next); } }));
  // Req 84: load the full details of one request when the Coordinator expands it.
  const toggleDetails = async (id) => {
    if (openId === id) { setOpenId(''); setDetails(null); return; }
    setOpenId(id); setDetails(null);
    try { const { data } = await coordinatorApi.get(`/extra-hours-requests/${encodeURIComponent(id)}`); setDetails(data.request); }
    catch (error) { setOpenId(''); setMessage(error.response?.data?.message || 'Unable to load the request details.'); }
  };
  const startDecision = (requestId, value) => { setDecision({ requestId, decision: value }); setResponseNote(''); };
  const cancelDecision = () => { setDecision(null); setResponseNote(''); };
  const saveDecision = async () => {
    if (!decision) return;
    setBusyId(decision.requestId); setMessage('');
    try {
      const { data } = await coordinatorApi.patch(`/extra-hours-requests/${encodeURIComponent(decision.requestId)}/decision`, { decision: decision.decision, note: responseNote });
      if (openId === decision.requestId) setDetails(data.request);
      cancelDecision();
      await load();
      setMessage(data.message); // after load(), which clears the message
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to save the decision.'); }
    finally { setBusyId(''); }
  };
  return <div className="admin-card">
    <h3>Extra-hours requests</h3>
    <p>Approve or reject a request with a response note. Approval re-checks the eligibility rules and confirms the itemized cost, then makes the request available for the student to settle; the hours and courses only become active after the student pays or defers. Every extra-hours request with its student, requesting Advisor, courses and hours, eligibility checks, itemized cost, Coordinator decision, settlement status and submission date. Search by student ID and combine filters for the requesting Advisor, Coordinator decision, and settlement.</p>
    <div className="filter-menu-toolbar"><FilterMenu title="Filter extra-hours requests" activeFilters={activeFilterItems} onClear={clearFilters} onApply={() => setFilters({ ...draftFilters })}>
      <section className="filter-menu-section"><h3>Request</h3><label className="admin-field">Student ID<input maxLength={100} value={draftFilters.search} onChange={(event) => update('search', event.target.value)} placeholder="Search student ID" /></label><label className="admin-field">Coordinator decision<select value={draftFilters.decision} onChange={(event) => update('decision', event.target.value)}><option value="">All decisions</option><option value="requiresAction">Requires action</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="withdrawn">Withdrawn</option></select></label><label className="admin-field">Requesting Advisor<select value={draftFilters.advisor} onChange={(event) => update('advisor', event.target.value)}><option value="">All advisors</option>{advisors.map((advisor) => <option key={advisor.email} value={advisor.email}>{advisor.name} · {advisor.email}</option>)}</select></label></section>
      <section className="filter-menu-section"><h3>Settlement</h3><label className="admin-field">Settlement option<select value={draftFilters.settlementOption} onChange={(event) => update('settlementOption', event.target.value)}><option value="">All options</option><option value="wallet">Wallet</option><option value="gateway">Payment gateway</option><option value="deferred">Deferred</option></select></label><label className="admin-field">Settlement status<select value={draftFilters.settlementStatus} onChange={(event) => update('settlementStatus', event.target.value)}><option value="">All statuses</option><option>Awaiting Payment Choice</option><option>Paid</option><option>Deferred to Next Installment</option><option>Failed</option><option>Cancelled</option><option>Refunded</option></select></label></section>
    </FilterMenu><span className="slot-change-result-count">{loading ? 'Updating…' : `${requests.length} requests`}</span></div>
    <ActiveFilterChips filters={activeFilterItems} />
    {message && <div className="admin-message" role="alert">{message}</div>}
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Submitted</th><th>Student</th><th>Requesting Advisor</th><th>Courses and requested hours</th><th>Eligibility checks</th><th>Itemized cost</th><th>Coordinator decision</th><th>Settlement</th><th></th></tr></thead><tbody>
      {requests.map((request) => {
        const summary = request.summary || {};
        const eligibility = summary.eligibility || { checks: [] };
        const cost = summary.cost || { items: [] };
        return <React.Fragment key={request._id}>
          <tr>
            <td>{when(summary.submittedAt || request.createdAt)}</td>
            <td>{summary.student?.fullName || request.student?.fullName || 'Student'}<br /><small>{summary.student?.studentId || request.studentId}</small>{summary.student?.academicStanding && <><br /><small>{summary.student.academicStanding} · Semester {summary.student.currentSemester}</small></>}</td>
            <td>{display(summary.requestingAdvisor?.name)}<br /><small>{display(summary.requestingAdvisor?.email)}</small></td>
            <td>{cost.items.map((item) => <div key={item.courseCode}>{item.courseCode}{item.courseName ? ` · ${item.courseName}` : ''} · {item.creditHours} hrs</div>)}<strong>Requested: {summary.requestedHours ?? 0} hours</strong>{summary.approvedHours != null && <><br /><small>Approved: {summary.approvedHours} hours</small></>}</td>
            <td><strong>{eligibility.eligible ? 'Eligible' : 'Not eligible'}</strong>{eligibility.standardHours != null && <><br /><small>{eligibility.standardHours} standard + {eligibility.requestedHours} = {eligibility.totalHours} of {eligibility.maximumHours} max</small></>}{eligibility.checks.map((check) => <div key={check.rule}><small>{check.passed ? '✓' : '✗'} {check.rule}</small></div>)}</td>
            <td>{cost.items.map((item) => <div key={item.courseCode}><small>{item.courseCode}: {item.creditHours} × {money(item.pricePerHour)} ({item.costType}) = {money(item.subtotal)}</small></div>)}<strong>Total: {money(cost.total)}</strong></td>
            <td>{summary.decision?.label || request.status}{summary.decision?.decidedBy && <><br /><small>{summary.decision.decidedBy} · {when(summary.decision.decidedAt)}</small></>}{summary.decision?.note && <><br /><small>Note: {summary.decision.note}</small></>}
              {request.status === 'requiresAction' && (decision?.requestId === request._id
                ? <div className="admin-form"><label className="admin-field">Response note (required)<textarea rows={3} maxLength={1000} value={responseNote} onChange={(event) => setResponseNote(event.target.value)} placeholder={decision.decision === 'approved' ? 'Explain the approval for the student' : 'Explain why the request is rejected'} /></label>
                  {decision.decision === 'approved' && <small>Approving confirms {summary.requestedHours} hours for {money(cost.total)}. {eligibility.eligible ? '' : 'This request does not currently pass the eligibility checks, so approval will be refused.'}</small>}
                  <span className="directory-actions extra-hours-confirm-actions"><button type="button" className={decision.decision === 'approved' ? 'admin-primary' : 'admin-danger'} disabled={busyId === request._id || !responseNote.trim()} onClick={saveDecision}>{busyId === request._id ? 'Saving…' : decision.decision === 'approved' ? 'Confirm approval' : 'Confirm rejection'}</button><button type="button" className="admin-secondary" disabled={busyId === request._id} onClick={cancelDecision}>Cancel</button></span></div>
                : <span className="directory-actions extra-hours-decision-actions"><button type="button" className="admin-primary" disabled={!!busyId} onClick={() => startDecision(request._id, 'approved')}>Approve</button><button type="button" className="admin-danger" disabled={!!busyId} onClick={() => startDecision(request._id, 'rejected')}>Reject</button></span>)}
            </td>
            <td>{summary.settlement?.option ? optionLabels[summary.settlement.option] || summary.settlement.option : '—'}<br /><small>{display(summary.settlement?.status)}</small></td>
            <td><button type="button" className="admin-secondary" onClick={() => toggleDetails(request._id)}>{openId === request._id ? 'Hide' : 'Details'}</button></td>
          </tr>
          {openId === request._id && <tr><td colSpan="9">{!details ? 'Loading request details…' : <div className="admin-form-grid">
            <div><h4>Request</h4><p><strong>Reason from Advisor:</strong> {display(details.summary.reason)}</p><p><strong>Student:</strong> {details.summary.student?.fullName} · {details.summary.student?.studentId} · {display(details.summary.student?.email)} · {display(details.summary.student?.major)} · GPA {details.summary.student?.gpa ?? '—'}</p><p><strong>Submitted:</strong> {when(details.summary.submittedAt)}</p></div>
            <div><h4>Eligibility</h4>{details.summary.eligibility.checks.map((check) => <p key={check.rule}>{check.passed ? '✓' : '✗'} <strong>{check.rule}</strong><br /><small>{check.detail}</small></p>)}</div>
            <div><h4>Coordinator decision</h4><p>{details.summary.decision.label}</p>{details.summary.decision.decidedBy && <p><small>{details.summary.decision.decidedBy} ({display(details.summary.decision.decidedByEmail)}) · {when(details.summary.decision.decidedAt)}</small></p>}<p><strong>Response note:</strong> {display(details.summary.decision.note)}</p></div>
            <div><h4>Settlement</h4><p>{details.summary.settlement.option ? optionLabels[details.summary.settlement.option] || details.summary.settlement.option : 'No settlement option chosen'} · {details.summary.settlement.status}</p>{details.summary.settlement.transactionReference && <p><small>Transaction: {details.summary.settlement.transactionReference}</small></p>}{details.summary.settlement.deferredChargeReference && <p><small>Deferred charge: {details.summary.settlement.deferredChargeReference} · {display(details.summary.settlement.nextInstallment)}</small></p>}{details.summary.settlement.confirmationDate && <p><small>Confirmed {when(details.summary.settlement.confirmationDate)}</small></p>}{details.summary.settlement.history.length > 0 && <ul>{details.summary.settlement.history.map((event, index) => <li key={`${event.status}-${index}`}>{event.status} · {when(event.at)}{event.note ? ` · ${event.note}` : ''}</li>)}</ul>}</div>
          </div>}</td></tr>}
        </React.Fragment>;
      })}
      {!requests.length && <tr><td colSpan="9">{loading ? 'Loading extra-hours requests…' : 'No extra-hours requests match these filters.'}</td></tr>}
    </tbody></table></div>
  </div>;
}
