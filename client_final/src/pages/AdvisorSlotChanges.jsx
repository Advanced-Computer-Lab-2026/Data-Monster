import React, { useCallback, useEffect, useState } from 'react';
import { schedulesApi } from '../services/api.js';
import SlotChangeComparison from './SlotChangeComparison.jsx';
import { describeSlotChangeStatus } from '../utils/slotChangeStatus.js';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';

const statusOptions = [
  ['pending', 'Pending'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['withdrawn', 'Withdrawn'],
];

export default function AdvisorSlotChanges({ user }) {
  const [filters, setFilters] = useState({ search: '', status: '', advisorEmail: '', courseId: '', from: '', to: '' });
  const [draftFilters, setDraftFilters] = useState({ search: '', status: '', advisorEmail: '', courseId: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ requests: [], advisors: [], courses: [], count: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState('');
  const [replacementSlotId, setReplacementSlotId] = useState('');
  const [responseNote, setResponseNote] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);
  const dialogRef = useDialogFocus(Boolean(selectedRequest), () => setSelectedRequest(null));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = Object.fromEntries(Object.entries({ ...filters, page, pageSize: 20 }).filter(([, value]) => value !== ''));
      const { data: response } = await schedulesApi.get('/advising-slot-change-requests', { params });
      setData(response); setMessage('');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load slot-change requests.');
    } finally { setLoading(false); }
  }, [filters, page]);

  useEffect(() => {
    const timer = window.setTimeout(load, filters.search ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, filters.search]);

  const update = (key, value) => setDraftFilters((current) => ({ ...current, [key]: value }));
  const applyFilters = () => { setFilters({ ...draftFilters }); setPage(1); };
  const clear = () => { const empty = { search: '', status: '', advisorEmail: '', courseId: '', from: '', to: '' }; setDraftFilters(empty); setFilters(empty); setPage(1); };
  const activeFilters = [
    ['search', 'Search', filters.search], ['status', 'Status', statusOptions.find(([value]) => value === filters.status)?.[1]],
    ['advisorEmail', 'Advisor', data.advisors.find((item) => item.email === filters.advisorEmail)?.fullName],
    ['courseId', 'Course', data.courses.find((item) => item.id === filters.courseId)?.code], ['from', 'From', filters.from], ['to', 'Through', filters.to]
  ].filter(([, , value]) => value).map(([key, label, value]) => ({ key, label, value, onRemove: () => { const emptyValue = { ...filters, [key]: '' }; setFilters(emptyValue); setDraftFilters(emptyValue); setPage(1); } }));
  const openRequest = async (request) => {
    setSelectedRequest(request); setComparison(null); setComparisonError(''); setReplacementSlotId(''); setResponseNote(''); setDecisionError(''); setComparisonLoading(true);
    try {
      const { data: detail } = await schedulesApi.get(`/advising/${encodeURIComponent(request.student?.studentId || '')}/slot-change-requests/${request.id}/alternatives`);
      setComparison(detail);
    } catch (error) { setComparisonError(error.response?.data?.message || 'Unable to load slot alternatives.'); }
    finally { setComparisonLoading(false); }
  };

  const decideRequest = async (decision) => {
    if (!selectedRequest) return;
    setDecisionBusy(true); setDecisionError('');
    try {
      const body = { decision, note: responseNote.trim() };
      if (decision === 'approved') body.replacementSlotId = replacementSlotId;
      const { data: result } = await schedulesApi.patch(`/advising/${encodeURIComponent(selectedRequest.student?.studentId || '')}/slot-change-requests/${selectedRequest.id}/decision`, body);
      setSelectedRequest((current) => ({ ...current, ...result.request }));
      await load();
      setMessage(`${result.message}. The student was notified.`);
    } catch (error) {
      setDecisionError(error.response?.data?.message || 'Unable to record the response.');
    } finally { setDecisionBusy(false); }
  };

  return <section className="admin-workspace slot-change-page">
    <div className="admin-heading slot-change-page-heading"><div><span className="admin-eyebrow">ADVISING WORKSPACE</span><h2>Slot-change requests</h2><p>{user?.role === 'coordinator' ? 'Find and review advising student requests.' : 'Find requests by student, course, status, advisor, or date.'}</p></div><button className="admin-secondary" onClick={load} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button></div>
    <div className="slot-change-filter-layout">
      <div className="slot-change-toolbar-row">
        <form className="directory-search-toolbar" onSubmit={(event) => { event.preventDefault(); applyFilters(); }}>
          <label className="admin-field directory-search-field">Search requests
            <input type="search" value={draftFilters.search} onChange={(event) => update('search', event.target.value)} placeholder="Student ID, student name, or course code" />
          </label>
          <button type="submit" className="admin-secondary">Search</button>
        </form>
      <FilterMenu title="Filter slot-change requests" activeFilters={activeFilters} onClear={clear} onApply={applyFilters}>
      <section className="filter-menu-section"><h3>Request</h3><label className="admin-field">Request status<select value={draftFilters.status} onChange={(event) => update('status', event.target.value)}><option value="">All statuses</option>{statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="admin-field">Course<select value={draftFilters.courseId} onChange={(event) => update('courseId', event.target.value)}><option value="">All courses</option>{data.courses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.name}</option>)}</select></label></section>
      <section className="filter-menu-section"><h3>Assignment and date</h3><label className="admin-field">Advisor<select value={draftFilters.advisorEmail} onChange={(event) => update('advisorEmail', event.target.value)}><option value="">All advisors</option>{data.advisors.map((advisor) => <option key={advisor.id} value={advisor.email}>{advisor.fullName}</option>)}</select></label><div className="filter-menu-date-grid"><label className="admin-field">Submitted from<input type="date" value={draftFilters.from} max={draftFilters.to || undefined} onChange={(event) => update('from', event.target.value)} /></label><label className="admin-field">Submitted through<input type="date" value={draftFilters.to} min={draftFilters.from || undefined} onChange={(event) => update('to', event.target.value)} /></label></div></section>
      </FilterMenu>
      <span className="slot-change-result-count">{loading ? 'Updating…' : `${data.count} ${data.count === 1 ? 'request' : 'requests'}`}</span>
      </div>
      <ActiveFilterChips filters={activeFilters} className="slot-change-active-chips" />
    </div>
    {message && <div className="admin-message" role="alert">{message}</div>}
    <div className="slot-change-results-heading"><div><h3>Matching requests</h3><p>Select a request to open its details.</p></div><span>{data.count} total</span></div>
    {loading && <div className="admin-card slot-change-empty" role="status"><span className="slot-change-spinner" /> Loading matching requests…</div>}
    {!loading && !data.requests.length && <div className="admin-card slot-change-empty" role="status"><strong>No requests found</strong><span>Try changing or clearing your filters.</span></div>}
    {!loading && <div className="slot-change-results">{data.requests.map((request) => <button type="button" className="slot-change-result" key={request.id} onClick={() => openRequest(request)}>
      <span className="slot-change-result-main"><span className="slot-change-course-code">{request.course?.code || 'Course'} <i>·</i> {request.componentType}</span><strong>{request.student?.fullName || 'Student'}</strong><span className="slot-change-result-meta">Student ID {request.student?.studentId || '—'} <i>·</i> {request.course?.name || 'Course name unavailable'}</span></span>
      <span className={`slot-change-status ${describeSlotChangeStatus(request.status).className}`} data-status={request.status}>{describeSlotChangeStatus(request.status).label}</span>
      <span className="slot-change-result-date">{request.requestedAt ? new Date(request.requestedAt).toLocaleDateString() : '—'}</span>
      <span className="slot-change-result-chevron" aria-hidden="true">›</span>
    </button>)}</div>}
    <div className="slot-change-pagination"><span>Page {page} of {Math.max(1, data.totalPages)}</span><div><button className="admin-secondary" disabled={loading || page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button><button className="admin-secondary" disabled={loading || page >= data.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button></div></div>
    {selectedRequest && <div className="slot-change-modal-overlay" role="presentation" onClick={() => setSelectedRequest(null)}>
      <section ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="slot-change-detail-title" onClick={(event) => event.stopPropagation()} className="admin-card slot-change-modal">
        <div className="slot-change-modal-heading"><div><span className="admin-eyebrow">REQUEST DETAILS</span><h2 id="slot-change-detail-title">{selectedRequest.course?.code || 'Slot change'}</h2><p>{selectedRequest.course?.name || ''} · {selectedRequest.componentType}</p></div><button type="button" className="slot-change-modal-close" aria-label="Close request details" onClick={() => setSelectedRequest(null)}>×</button></div>
        <div className="slot-change-detail-status"><span className={`slot-change-status ${describeSlotChangeStatus(selectedRequest.status).className}`} data-status={selectedRequest.status}>{describeSlotChangeStatus(selectedRequest.status).label}</span><span>Submitted {selectedRequest.requestedAt ? new Date(selectedRequest.requestedAt).toLocaleString() : '—'}</span></div>
        <dl className="admin-detail-grid">
          <div><dt>Student</dt><dd>{selectedRequest.student?.fullName || '—'} · {selectedRequest.student?.studentId || '—'}</dd></div>
          <div><dt>Assigned advisor</dt><dd>{selectedRequest.student?.assignedAdvisorEmail || '—'}</dd></div>
          <div><dt>Course</dt><dd>{selectedRequest.course?.code || '—'} · {selectedRequest.course?.name || ''}</dd></div>
          <div><dt>Academic term</dt><dd>{selectedRequest.term?.name || '—'}</dd></div>
          <div><dt>Status</dt><dd>{describeSlotChangeStatus(selectedRequest.status).label}</dd></div>
          <div><dt>Submitted</dt><dd>{selectedRequest.requestedAt ? new Date(selectedRequest.requestedAt).toLocaleString() : '—'}</dd></div>
          <div><dt>Current slot</dt><dd>{selectedRequest.currentSlot ? `${selectedRequest.currentSlot.groupNumber} · ${selectedRequest.currentSlot.day} ${selectedRequest.currentSlot.startTime}–${selectedRequest.currentSlot.endTime}${selectedRequest.currentSlot.room ? ` · ${selectedRequest.currentSlot.room}` : ''}` : '—'}</dd></div>
          <div><dt>Student preference</dt><dd>{selectedRequest.preferenceNote || 'No preference note provided'}</dd></div>
          {selectedRequest.response && <div><dt>Response</dt><dd>{selectedRequest.response.note || '—'}{selectedRequest.response.by ? ` · ${selectedRequest.response.by}` : ''}{selectedRequest.response.at ? ` · ${new Date(selectedRequest.response.at).toLocaleString()}` : ''}</dd></div>}
          {selectedRequest.replacementSlot && <div><dt>Approved replacement slot</dt><dd>{`${selectedRequest.replacementSlot.groupNumber} · ${selectedRequest.replacementSlot.day} ${selectedRequest.replacementSlot.startTime}–${selectedRequest.replacementSlot.endTime}${selectedRequest.replacementSlot.room ? ` · ${selectedRequest.replacementSlot.room}` : ''}`}</dd></div>}
        </dl>
        {comparisonLoading && <div className="slot-compare-loading">Comparing available slots…</div>}
        {comparisonError && <div className="admin-message" role="alert">{comparisonError}</div>}
        {!comparisonLoading && comparison && <SlotChangeComparison comparison={comparison} selectable={selectedRequest.status === 'pending'} selectedSlotId={replacementSlotId} onSelect={setReplacementSlotId} />}
        {selectedRequest.status === 'pending' && <div className="slot-change-decision-form">
          <label className="admin-field">Response note (optional)<textarea rows={3} maxLength={1000} value={responseNote} onChange={(event) => setResponseNote(event.target.value)} placeholder="Explain your decision to the student" /></label>
          {decisionError && <div className="admin-message" role="alert">{decisionError}</div>}
          <div className="directory-actions"><button type="button" className="admin-primary" disabled={decisionBusy || !replacementSlotId || !comparison} onClick={() => decideRequest('approved')}>{decisionBusy ? 'Saving…' : 'Approve request'}</button><button type="button" className="admin-danger" disabled={decisionBusy} onClick={() => decideRequest('rejected')}>{decisionBusy ? 'Saving…' : 'Reject request'}</button></div>
          {!replacementSlotId && <small>Select an available replacement slot before approving. Rejection does not require a slot.</small>}
        </div>}
      </section>
    </div>}
  </section>;
}
