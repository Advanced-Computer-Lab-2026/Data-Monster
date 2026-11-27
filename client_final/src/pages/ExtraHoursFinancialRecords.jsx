import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { adminApi, coordinatorApi } from '../services/api.js';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';

const PAGE_SIZE = 25;
const STATUSES = ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded', 'Not settled'];
const OPTIONS = ['wallet', 'gateway', 'deferred'];

export default function ExtraHoursFinancialRecords({ user }) {
  const recordsApi = user?.role === 'administrator' ? adminApi : coordinatorApi;
  const [filters, setFilters] = useState({ search: '', from: '', to: '', settlementOption: '', status: '' });
  const [draftFilters, setDraftFilters] = useState({ search: '', from: '', to: '', settlementOption: '', status: '' });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ records: [], count: 0, totalPages: 0 });
  const [selected, setSelected] = useState(null);
  const [reversalRequest, setReversalRequest] = useState(null);
  const [reversalNote, setReversalNote] = useState('');
  const [confirmReversal, setConfirmReversal] = useState(false);
  const [reversalBusy, setReversalBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [modalScale, setModalScale] = useState(1);
  const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [detailMessage, setDetailMessage] = useState('');
  const [exporting, setExporting] = useState(false);
  const closeButtonRef = useRef(null);
  const modalRef = useRef(null);
  const returnFocusRef = useRef(null);
  const reversalDialogRef = useDialogFocus(confirmReversal, () => { if (!reversalBusy) setConfirmReversal(false); });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = Object.fromEntries(Object.entries({ ...filters, page, pageSize: PAGE_SIZE }).filter(([, value]) => value !== ''));
      const { data } = await recordsApi.get('/extra-hours-financial-records', { params });
      setResult(data);
      setLoadError(false);
      setMessage('');
    } catch (error) {
      setLoadError(true);
      setMessage(error.response?.data?.message || 'Unable to load financial records.');
    } finally {
      setLoading(false);
    }
  }, [filters, page, recordsApi]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!selected) return undefined;
    closeButtonRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setSelected(null);
        return;
      }
      if (event.key === 'Tab') {
        const focusable = modalRef.current?.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])');
        if (!focusable?.length) return;
        const first = focusable[0]; const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.body.style.overflow = previousOverflow;
      returnFocusRef.current?.focus?.();
    };
  }, [selected]);

  useLayoutEffect(() => {
    if (!selected || !modalRef.current) return undefined;
    const fitModal = () => {
      const modal = modalRef.current;
      if (!modal) return;
      const heightScale = (window.innerHeight - 36) / modal.scrollHeight;
      const widthScale = (window.innerWidth - 36) / modal.scrollWidth;
      setModalScale(Math.min(1, heightScale, widthScale));
    };
    fitModal();
    window.addEventListener('resize', fitModal);
    return () => window.removeEventListener('resize', fitModal);
  }, [selected]);

  const changeFilter = (key, value) => {
    setDraftFilters((current) => ({ ...current, [key]: value }));
  };
  const submitSearch = (event) => {
    event.preventDefault();
    setFilters((current) => ({ ...current, search: draftFilters.search }));
    setPage(1);
  };

  const clearFilters = () => {
    const empty = { search: '', from: '', to: '', settlementOption: '', status: '' };
    setDraftFilters(empty); setFilters(empty);
    setPage(1);
  };
  const activeFilterItems = Object.entries(filters).filter(([, value]) => value).map(([key, value]) => ({ key, label: ({ search: 'Search', from: 'From', to: 'Through', settlementOption: 'Method', status: 'Status' })[key], value, onRemove: () => { const next = { ...filters, [key]: '' }; setFilters(next); setDraftFilters(next); setPage(1); } }));

  const exportRecords = async () => {
    setExporting(true);
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''));
      const { data } = await recordsApi.get('/extra-hours-financial-records/export', { params, responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'extra-hours-financial-records.csv';
      link.click();
      URL.revokeObjectURL(url);
      setMessage('Filtered financial records exported.');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to export financial records.');
    } finally { setExporting(false); }
  };

  const openRecord = async (record) => {
    returnFocusRef.current = document.activeElement;
    setSelected(null);
    setReversalRequest(null);
    setConfirmReversal(false);
    setReversalNote('');
    setDetailMessage('');
    setDetailLoading(true);
    try {
      const { data } = await recordsApi.get(`/extra-hours-financial-records/${record.id}`);
      setSelected(data.record);
      if (user?.role === 'coordinator' && !data.record.extraHours?.reversal) {
        try {
          const { data: actionData } = await coordinatorApi.get('/action-requests');
          const expectedType = data.record.extraHours?.paymentStatus === 'Paid' ? 'financialReversal'
            : data.record.extraHours?.paymentStatus === 'Deferred to Next Installment' ? 'deferredCharge' : '';
          const matchingRequest = (actionData.requests || []).find((request) => request.relatedId === String(data.record._id)
            && request.type === expectedType && request.status === 'requiresAction');
          setReversalRequest(matchingRequest || null);
        } catch (error) {
          setDetailMessage(error.response?.data?.message || 'Unable to check for a pending financial reversal request.');
        }
      }
    } catch (error) {
      setDetailMessage(error.response?.data?.message || 'Unable to load financial record details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const resolveReversal = async () => {
    if (!reversalRequest || reversalBusy) return;
    setReversalBusy(true);
    try {
      await coordinatorApi.patch(`/action-requests/${reversalRequest._id}/decision`, { decision: 'approved', note: reversalNote.trim() });
      setConfirmReversal(false);
      setReversalRequest(null);
      setReversalNote('');
      const { data } = await recordsApi.get(`/extra-hours-financial-records/${selected._id}`);
      setSelected(data.record);
      await load();
      setDetailMessage('Financial reversal completed. The record and list were refreshed.');
    } catch (error) {
      setDetailMessage(error.response?.data?.message || 'Unable to complete the financial reversal.');
    } finally {
      setReversalBusy(false);
    }
  };

  const field = (key, label, options) => <label className="admin-field" key={key}>
    {label}
    {options ? <select value={draftFilters[key]} onChange={(event) => changeFilter(key, event.target.value)}>
      <option value="">All</option>{options.map((value) => <option key={value} value={value}>{value}</option>)}
    </select> : <input type={key === 'from' || key === 'to' ? 'date' : 'search'} value={draftFilters[key]} onChange={(event) => changeFilter(key, event.target.value)} />}
  </label>;

  const records = result.records || [];
  return <section className="admin-workspace financial-records-page">
    <div className="financial-hero"><div><span className="admin-eyebrow">FINANCE LEDGER</span><h2>Extra-hours records</h2><p>Find a charge, review its settlement, and inspect the request details.</p></div><div className="directory-actions"><button className="admin-secondary" onClick={exportRecords} disabled={exporting}>{exporting ? 'Exporting…' : 'Export filtered CSV'}</button><button className="admin-secondary" onClick={load} disabled={loading}><span aria-hidden="true">↻</span> Refresh</button></div></div>

    <div className="directory-filter-toolbar financial-records-filter-toolbar">
      <div className="directory-control-card directory-quick-search"><span className="admin-eyebrow">QUICK SEARCH</span><form className="directory-search-toolbar" onSubmit={submitSearch}>
        <label className="admin-field directory-search-field">Student ID, request ID, or reference<input type="search" value={draftFilters.search} onChange={(event) => changeFilter('search', event.target.value)} placeholder="Search extra-hours records" /></label>
        <button type="submit" className="admin-secondary" disabled={loading}>Search</button>
      </form></div>
      <div className="directory-control-card directory-filter-control"><span className="admin-eyebrow">REFINE RESULTS</span><FilterMenu title="Filter extra-hours records" activeFilters={activeFilterItems} onClear={clearFilters} onApply={() => { setFilters({ ...draftFilters }); setPage(1); }}>
      <section className="filter-menu-section"><h3>Record</h3><label className="admin-field">Payment status<select value={draftFilters.status} onChange={(event) => changeFilter('status', event.target.value)}><option value="">All statuses</option>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label><label className="admin-field">Settlement method<select value={draftFilters.settlementOption} onChange={(event) => changeFilter('settlementOption', event.target.value)}><option value="">All methods</option>{OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}</select></label></section>
      <section className="filter-menu-section"><h3>Date range</h3><div className="filter-menu-date-grid">{field('from', 'From date')}{field('to', 'Through date')}</div></section>
      </FilterMenu></div>
      <span className="slot-change-result-count">{loading ? 'Updating…' : `${result.count || 0} records`}</span>
    </div>
    <ActiveFilterChips filters={activeFilterItems} />

    {message && <div className="admin-message" role={loadError ? 'alert' : 'status'}>{message}{loadError && <button type="button" className="admin-secondary" onClick={load} disabled={loading}>Retry</button>}</div>}
    <div className="admin-card financial-results-card"><div className="financial-results-heading"><div><span className="financial-section-kicker">LEDGER</span><h3>Search results</h3><p>{result.count || 0} {result.count === 1 ? 'record' : 'records'} found</p></div><span className="financial-page-count">Page {page} <span>of {Math.max(1, result.totalPages || 0)}</span></span></div>
      <div className="admin-table-wrap financial-table-wrap"><table className="admin-table financial-ledger-table"><thead><tr><th>Student</th><th>Request</th><th>Amount</th><th>Settlement</th><th>Reference</th><th>Actions</th></tr></thead><tbody>
      {records.map((record) => <tr key={record.id}>
        <td data-label="Student"><span className="financial-ledger-person"><strong>{record.student?.fullName || '—'}</strong><small>{record.student?.studentId || '—'}</small></span></td>
        <td data-label="Request"><span className="financial-ledger-request"><strong>{record.requestId}</strong><small>{record.date ? new Date(record.date).toLocaleDateString() : '—'}</small></span></td>
        <td data-label="Amount"><strong className="financial-ledger-amount">EGP {Number(record.amount || 0).toFixed(2)}</strong></td>
        <td data-label="Settlement"><span className="financial-ledger-settlement"><small>{record.settlementOption || 'Method unavailable'}</small><span className={`financial-status financial-status-${String(record.status).toLowerCase().replaceAll(' ', '-')}`}>{record.status}</span></span></td>
        <td data-label="Reference"><span className="financial-ledger-reference" title={record.reference}>{record.reference || '—'}</span></td>
        <td data-label="Actions"><button type="button" className="financial-open-button" onClick={() => openRecord(record)} disabled={detailLoading}>View details <span aria-hidden="true">→</span></button></td>
      </tr>)}
      {!records.length && (loading || loadError) && <tr className="financial-empty-row"><td colSpan="6"><strong role={loading ? 'status' : undefined}>{loading ? 'Loading records…' : 'Records could not be loaded. Retry the search above.'}</strong></td></tr>}
      {!records.length && !loading && !loadError && <tr className="financial-empty-row"><td colSpan="6"><span className="financial-empty-icon" aria-hidden="true">⌕</span><strong>No records found</strong><span>Try changing or clearing your search filters.</span></td></tr>}
    </tbody></table></div>
      <div className="financial-pagination"><span>Showing {records.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{(page - 1) * PAGE_SIZE + records.length} of {result.count || 0}</span><div><button className="admin-secondary" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1}>← Previous</button><button className="admin-secondary" onClick={() => setPage((current) => current + 1)} disabled={loading || page >= (result.totalPages || 0)}>Next →</button></div></div>
    </div>
    {detailLoading && <div className="admin-message financial-loading" role="status">Loading financial record details…</div>}
    {detailMessage && <div className="admin-message" role="alert">{detailMessage}</div>}
    {selected && <div className="financial-modal-overlay" role="presentation" onClick={() => setSelected(null)}><section ref={modalRef} style={{ '--financial-modal-scale': modalScale }} className="admin-card financial-detail-card" role="dialog" aria-modal="true" aria-labelledby="financial-detail-title" onClick={(event) => event.stopPropagation()}><div className="financial-detail-heading"><div><span className="admin-eyebrow">RECORD DETAILS</span><h3 id="financial-detail-title">{selected.student?.fullName || 'Financial record'}</h3><p>{selected.student?.studentId || '—'} <span>·</span> Request {selected._id}</p></div><button ref={closeButtonRef} className="financial-modal-close" aria-label="Close financial record details" onClick={() => setSelected(null)}>×</button></div>
      <div className="financial-detail-stats"><div><span>Total charge</span><strong>EGP {Number(selected.extraHours?.totalCost ?? selected.extraHours?.amount ?? 0).toFixed(2)}</strong></div><div><span>Approved hours</span><strong>{selected.extraHours?.approvedHours ?? '—'}</strong></div><div><span>Payment status</span><strong>{selected.extraHours?.paymentStatus || 'Not settled'}</strong></div><div><span>Settlement method</span><strong>{selected.extraHours?.settlementOption || '—'}</strong></div></div>
      <div className="financial-detail-grid"><section><h4>Request</h4><dl><div><dt>Request status</dt><dd>{selected.status}</dd></div><div><dt>Requested hours</dt><dd>{selected.extraHours?.requestedAmount ?? '—'}</dd></div><div><dt>Request details</dt><dd>{selected.details || '—'}</dd></div><div><dt>Decision note</dt><dd>{selected.decisionNote || '—'}</dd></div><div><dt>Decision by</dt><dd>{selected.decidedByName || '—'}</dd></div></dl></section><section><h4>Settlement</h4><dl><div><dt>Reference</dt><dd>{selected.reference || '—'}</dd></div><div><dt>Installment</dt><dd>{selected.extraHours?.nextInstallment || '—'}</dd></div><div><dt>Confirmed</dt><dd>{selected.extraHours?.confirmationDate ? new Date(selected.extraHours.confirmationDate).toLocaleString() : '—'}</dd></div><div><dt>Decision date</dt><dd>{selected.decidedAt ? new Date(selected.decidedAt).toLocaleString() : '—'}</dd></div></dl></section></div>
      <div className="financial-modal-lower-grid"><div className="financial-detail-section"><h4>Approved courses</h4><div className="admin-table-wrap"><table className="admin-table financial-table"><thead><tr><th>Course</th><th>Hours</th><th>Rate</th></tr></thead><tbody>
        {(selected.extraHours?.courses || []).map((item, index) => <tr key={`${item.courseCode || item.course?.code || index}-${index}`}><td>{item.course?.code || item.courseCode || '—'}{item.course?.name ? ` · ${item.course.name}` : ''}</td><td>{item.creditHours ?? '—'}</td><td>{item.pricePerHour == null ? '—' : `EGP ${Number(item.pricePerHour).toFixed(2)}`}</td></tr>)}
        {!selected.extraHours?.courses?.length && <tr><td colSpan="3">No course items recorded.</td></tr>}
      </tbody></table></div>
      </div><div className="financial-detail-section"><h4>Settlement history</h4>{(selected.extraHours?.history || []).length ? <ol className="financial-history">{selected.extraHours.history.map((event, index) => <li key={`${event.status}-${event.at}-${index}`}><strong>{event.status}</strong><span>{event.at ? new Date(event.at).toLocaleString() : '—'}</span><span>{event.reference || '—'}</span>{event.note && <span className="financial-history-note">{event.note}</span>}</li>)}</ol> : <p className="financial-no-history">No settlement history recorded.</p>}</div></div>
      {detailMessage && <div className="admin-message" role="status">{detailMessage}</div>}
      {reversalRequest && !selected.extraHours?.reversal && <div className="financial-detail-section"><h4>Financial reversal</h4><p>{reversalRequest.type === 'financialReversal' ? 'A paid charge has a pending refund request.' : 'A deferred charge has a pending cancellation request.'}</p>
        {!confirmReversal ? <button type="button" className="admin-danger" onClick={() => { setReversalNote(''); setConfirmReversal(true); }}>{reversalRequest.type === 'financialReversal' ? 'Refund paid' : 'Cancel deferred'}</button> : <div ref={reversalDialogRef} tabIndex={-1} className="financial-reversal-confirm" role="alertdialog" aria-modal="true" aria-labelledby="financial-reversal-title"><h4 id="financial-reversal-title">{reversalRequest.type === 'financialReversal' ? 'Refund this paid charge?' : 'Cancel this deferred charge?'}</h4><p>{reversalRequest.type === 'financialReversal' ? 'The amount will be returned to the student’s wallet and the record will show Refunded.' : 'The charge will be removed from the next installment and the record will show Cancelled.'}</p><label className="admin-field">Note (optional)<textarea rows="3" maxLength="1000" value={reversalNote} onChange={(event) => setReversalNote(event.target.value)} /></label><div className="directory-actions"><button type="button" className="admin-secondary" disabled={reversalBusy} onClick={() => setConfirmReversal(false)}>Cancel</button><button type="button" className="admin-danger" disabled={reversalBusy} onClick={resolveReversal}>{reversalBusy ? 'Processing…' : 'Confirm'}</button></div></div>}
      </div>}
    </section></div>}
  </section>;
}
