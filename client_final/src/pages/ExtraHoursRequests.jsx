import React, { useCallback, useEffect, useState } from 'react';
import { coordinatorApi } from '../services/api.js';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';

const initial = { search: '', advisor: '', decision: '', settlementOption: '', settlementStatus: '' };
const display = (value) => value || '—';
const money = (value) => `EGP ${Number(value || 0).toLocaleString()}`;
const when = (value) => value ? new Date(value).toLocaleString() : '—';
const optionLabels = { wallet: 'Wallet', gateway: 'Payment gateway', deferred: 'Deferred to next installment' };
const statusClass = (value = '') => String(value).replace(/[^a-z]/gi, '').toLowerCase();
const statusLabel = (value = '') => ({ requiresAction: 'Awaiting decision', approved: 'Approved', settled: 'Settled', rejected: 'Rejected', withdrawn: 'Withdrawn' }[value] || value || 'Not recorded');

export default function ExtraHoursRequests() {
  const [filters, setFilters] = useState(initial);
  const [draftFilters, setDraftFilters] = useState(initial);
  const [requests, setRequests] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState('');
  const [details, setDetails] = useState(null);
  const detailsDialogRef = useDialogFocus(Boolean(openId), () => { setOpenId(''); setDetails(null); }, 'extra-hours-request-details');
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
  const searchRequests = (event) => { event.preventDefault(); setFilters({ ...draftFilters }); };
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
  return <section className="admin-workspace extra-hours-coordinator-workspace">
    <header className="admin-heading"><div><span className="admin-eyebrow">COORDINATOR WORKSPACE</span><h2>Extra-hours requests</h2><p>Review eligibility and costs, record a decision, and track settlement status.</p></div></header>
    <div className="directory-filter-toolbar extra-hours-request-toolbar">
      <div className="directory-control-card directory-quick-search"><span className="admin-eyebrow">QUICK SEARCH</span><form className="directory-search-toolbar" onSubmit={searchRequests}>
        <label className="admin-field directory-search-field">Student ID<input maxLength={100} value={draftFilters.search} onChange={(event) => update('search', event.target.value)} placeholder="Search by student ID" /></label>
        <button type="submit" className="admin-secondary">Search</button>
      </form></div>
      <div className="directory-control-card directory-filter-control"><span className="admin-eyebrow">REFINE RESULTS</span><FilterMenu title="Filter extra-hours requests" activeFilters={activeFilterItems} onClear={clearFilters} onApply={() => setFilters({ ...draftFilters })}>
      <section className="filter-menu-section"><h3>Request</h3><label className="admin-field">Coordinator decision<select value={draftFilters.decision} onChange={(event) => update('decision', event.target.value)}><option value="">All decisions</option><option value="requiresAction">Requires action</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="withdrawn">Withdrawn</option></select></label><label className="admin-field">Requesting Advisor<select value={draftFilters.advisor} onChange={(event) => update('advisor', event.target.value)}><option value="">All advisors</option>{advisors.map((advisor) => <option key={advisor.email} value={advisor.email}>{advisor.name} · {advisor.email}</option>)}</select></label></section>
      <section className="filter-menu-section"><h3>Settlement</h3><label className="admin-field">Settlement option<select value={draftFilters.settlementOption} onChange={(event) => update('settlementOption', event.target.value)}><option value="">All options</option><option value="wallet">Wallet</option><option value="gateway">Payment gateway</option><option value="deferred">Deferred</option></select></label><label className="admin-field">Settlement status<select value={draftFilters.settlementStatus} onChange={(event) => update('settlementStatus', event.target.value)}><option value="">All statuses</option><option>Awaiting Payment Choice</option><option>Paid</option><option>Deferred to Next Installment</option><option>Failed</option><option>Cancelled</option><option>Refunded</option></select></label></section>
      </FilterMenu></div>
      <span className="slot-change-result-count">{loading ? 'Updating…' : `${requests.length} requests`}</span>
    </div>
    <ActiveFilterChips filters={activeFilterItems} />
    {message && <div className="admin-message" role="alert">{message}</div>}
    <section className="admin-card extra-hours-coordinator-card">
    <div className="admin-table-wrap extra-hours-coordinator-table-wrap"><table className="admin-table extra-hours-coordinator-table"><thead><tr><th>Submitted</th><th>Student</th><th>Request and eligibility</th><th>Cost and settlement</th><th>Decision and actions</th></tr></thead><tbody>
      {requests.map((request) => {
        const summary = request.summary || {};
        const eligibility = summary.eligibility || { checks: [] };
        const cost = summary.cost || { items: [] };
        return <React.Fragment key={request._id}>
          <tr>
            <td className="extra-hours-date-cell" data-label="Submitted">{when(summary.submittedAt || request.createdAt)}</td>
            <td data-label="Student"><span className="extra-hours-table-person"><strong>{summary.student?.fullName || request.student?.fullName || 'Student'}</strong><b>{summary.student?.studentId || request.studentId}</b>{summary.student?.academicStanding && <small>{summary.student.academicStanding} · Semester {summary.student.currentSemester}</small>}<small className="extra-hours-advisor-summary">Advisor: {display(summary.requestingAdvisor?.name)} · {display(summary.requestingAdvisor?.email)}</small></span></td>
            <td data-label="Request and eligibility"><div className="extra-hours-table-courses">{cost.items.map((item) => <div key={item.courseCode}><strong>{item.courseCode}</strong><small>{item.courseName ? `${item.courseName} · ` : ''}{item.creditHours} credit hours</small></div>)}</div><div className="extra-hours-request-meta"><span className="extra-hours-hours-pill">Requested {summary.requestedHours ?? 0} hrs</span>{summary.approvedHours != null && <small className="extra-hours-approved-hours">Approved {summary.approvedHours} hrs</small>}</div><div className="extra-hours-eligibility-summary"><span className={`extra-hours-status-badge ${eligibility.eligible ? 'is-eligible' : 'is-ineligible'}`}>{eligibility.eligible ? 'Eligible' : 'Not eligible'}</span>{eligibility.standardHours != null && <small className="extra-hours-limit-summary">{eligibility.standardHours} + {eligibility.requestedHours} = {eligibility.totalHours} / {eligibility.maximumHours} max hours</small>}</div></td>
            <td data-label="Cost and settlement"><strong className="extra-hours-total-cost">Total {money(cost.total)}</strong><span className="extra-hours-settlement-option">{summary.settlement?.option ? optionLabels[summary.settlement.option] || summary.settlement.option : 'No method chosen'}</span><span className={`extra-hours-status-badge status-${statusClass(summary.settlement?.status)}`}>{display(summary.settlement?.status)}</span></td>
            <td data-label="Decision and actions"><div className="extra-hours-decision-summary"><span className={`extra-hours-status-badge status-${statusClass(request.status)}`}>{summary.decision?.label || statusLabel(request.status)}</span>{summary.decision?.decidedBy && <small className="extra-hours-decision-meta">{summary.decision.decidedBy} · {when(summary.decision.decidedAt)}</small>}{summary.decision?.note && <small className="extra-hours-decision-meta">Note: {summary.decision.note}</small>}</div><div className="extra-hours-table-actions"><button type="button" className="admin-secondary" aria-haspopup="dialog" aria-expanded={openId === request._id} onClick={() => toggleDetails(request._id)}>{openId === request._id ? 'Hide details' : 'View details'}</button>{request.status === 'requiresAction' && (decision?.requestId === request._id
                ? <div className="admin-form extra-hours-decision-form"><label className="admin-field">Response note<textarea rows={3} maxLength={1000} value={responseNote} onChange={(event) => setResponseNote(event.target.value)} placeholder={decision.decision === 'approved' ? 'Explain the approval for the student' : 'Explain why the request is rejected'} /></label>{decision.decision === 'approved' && <small>Approval confirms {summary.requestedHours} hours for {money(cost.total)}.{eligibility.eligible ? '' : ' This request does not pass eligibility checks.'}</small>}<span className="extra-hours-decision-actions"><button type="button" className={decision.decision === 'approved' ? 'admin-primary' : 'admin-danger'} disabled={busyId === request._id || !responseNote.trim()} onClick={saveDecision}>{busyId === request._id ? 'Saving…' : decision.decision === 'approved' ? 'Confirm approval' : 'Confirm rejection'}</button><button type="button" className="admin-secondary" disabled={busyId === request._id} onClick={cancelDecision}>Cancel</button></span></div>
                : <span className="extra-hours-decision-actions"><button type="button" className="admin-primary" disabled={!!busyId} onClick={() => startDecision(request._id, 'approved')}>Approve</button><button type="button" className="admin-danger" disabled={!!busyId} onClick={() => startDecision(request._id, 'rejected')}>Reject</button></span>)}</div></td>
          </tr>
        </React.Fragment>;
      })}
      {!requests.length && loading && <tr><td colSpan="5" role="status">Loading extra-hours requests…</td></tr>}
      {!requests.length && !loading && !message && <tr><td colSpan="5">No extra-hours requests match these filters.</td></tr>}
    </tbody></table></div>
    {openId && <div className="workflow-request-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setOpenId(''); setDetails(null); } }}>
      <section ref={detailsDialogRef} tabIndex={-1} className="admin-card workflow-request-modal extra-hours-details-modal" role="dialog" aria-modal="true" aria-labelledby="extra-hours-details-title" aria-describedby="extra-hours-details-description">
        <header className="admin-card-title"><div><span className="admin-eyebrow">EXTRA-HOURS REQUEST</span><h3 id="extra-hours-details-title">{details?.summary?.student?.fullName || 'Request details'}</h3><p>{details?.summary?.student?.studentId || ''}{details?.summary?.submittedAt ? ` · Submitted ${when(details.summary.submittedAt)}` : ''}</p></div><button type="button" className="slot-change-modal-close" aria-label="Close request details" onClick={() => { setOpenId(''); setDetails(null); }}>×</button></header>
        {!details ? <div id="extra-hours-details-description" className="directory-loading-state" role="status"><span className="directory-loading-spinner" aria-hidden="true"/><span><strong>Loading request details</strong><small>Please wait…</small></span></div> : <div id="extra-hours-details-description" className="admin-form-grid extra-hours-expanded-grid">
          <div><h4>Request</h4><p><strong>Reason from Advisor:</strong> {display(details.summary.reason)}</p><p><strong>Student:</strong> {details.summary.student?.fullName} · {details.summary.student?.studentId} · {display(details.summary.student?.email)} · {display(details.summary.student?.major)} · GPA {details.summary.student?.gpa ?? '—'}</p><p><strong>Submitted:</strong> {when(details.summary.submittedAt)}</p></div>
          <div><h4>Eligibility</h4>{details.summary.eligibility.checks.map((check) => <p key={check.rule}>{check.passed ? '✓' : '✗'} <strong>{check.rule}</strong><br/><small>{check.detail}</small></p>)}<p><strong>Hour limit:</strong> {details.summary.eligibility.standardHours} standard + {details.summary.eligibility.requestedHours} requested = {details.summary.eligibility.totalHours} of {details.summary.eligibility.maximumHours} max</p></div>
          <div><h4>Itemized cost</h4>{details.summary.cost.items.map((item) => <p key={item.courseCode}><strong>{item.courseCode}</strong> · {item.creditHours} × {money(item.pricePerHour)} ({item.costType}) = {money(item.subtotal)}</p>)}<p><strong>Total:</strong> {money(details.summary.cost.total)}</p></div>
          <div><h4>Coordinator decision</h4><p>{details.summary.decision.label}</p>{details.summary.decision.decidedBy && <p><small>{details.summary.decision.decidedBy} ({display(details.summary.decision.decidedByEmail)}) · {when(details.summary.decision.decidedAt)}</small></p>}<p><strong>Response note:</strong> {display(details.summary.decision.note)}</p></div>
          <div><h4>Settlement</h4><p>{details.summary.settlement.option ? optionLabels[details.summary.settlement.option] || details.summary.settlement.option : 'No settlement option chosen'} · {details.summary.settlement.status}</p>{details.summary.settlement.transactionReference && <p><small>Transaction: {details.summary.settlement.transactionReference}</small></p>}{details.summary.settlement.deferredChargeReference && <p><small>Deferred charge: {details.summary.settlement.deferredChargeReference} · {display(details.summary.settlement.nextInstallment)}</small></p>}{details.summary.settlement.confirmationDate && <p><small>Confirmed {when(details.summary.settlement.confirmationDate)}</small></p>}{details.summary.settlement.history.length > 0 && <ul>{details.summary.settlement.history.map((event, index) => <li key={`${event.status}-${index}`}>{event.status} · {when(event.at)}{event.note ? ` · ${event.note}` : ''}</li>)}</ul>}</div>
        </div>}
      </section>
    </div>}
    </section>
  </section>;
}
