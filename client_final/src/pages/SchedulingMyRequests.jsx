import React, { useCallback, useEffect, useRef, useState } from 'react';
import { studentsApi } from '../services/api.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import SchedulePreviewModal from '../components/SchedulePreviewModal.jsx';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';
import { formatScheduleTime } from '../utils/scheduleCalendar.js';

const statusLabel = (request) => {
  if (request.status === 'Open' || request.status === 'pending') return 'Pending';
  if (request.status === 'Completed') return 'Completed';
  if (request.status === 'approved') return 'Accepted';
  if (request.status === 'rejected') return 'Rejected';
  if (request.status === 'withdrawn' || request.status === 'Withdrawn') return 'Withdrawn';
  if (request.status === 'Expired') return 'Expired';
  return request.status;
};
const statusClass = (status) => ({ Pending: 'pending', Accepted: 'accepted', Completed: 'accepted', Rejected: 'rejected', Withdrawn: 'withdrawn', Expired: 'withdrawn' }[status] || 'pending');
const slotText = (slot) => slot ? `${slot.type || ''} · Group ${slot.groupNumber ?? '—'} · ${slot.day || ''} ${formatScheduleTime(slot.startTime)}–${formatScheduleTime(slot.endTime)} · ${slot.room || 'Room not set'}` : '—';

export default function SchedulingMyRequests({ user, embedded = false }) {
  const { requestConfirmation } = useConfirmation();
  const studentId = user.studentId || user._id;
  const base = `/${encodeURIComponent(studentId)}/schedule`;
  const [requests, setRequests] = useState([]);
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [draftType, setDraftType] = useState('');
  const [draftStatus, setDraftStatus] = useState('');
  const [selected, setSelected] = useState(null);
  const [schedulePreview, setSchedulePreview] = useState(null);
  const previewReturnFocusRef = useRef(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const requestDetailsRef = useDialogFocus(Boolean(selected), () => setSelected(null), selected?.id || 'request-details');
  const load = useCallback(async () => {
    try {
      const params = {};
      if (type) params.type = type;
      if (status) params.status = status;
      const { data } = await studentsApi.get('/scheduling-requests/me', { params });
      setRequests(data.requests || []);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load your scheduling requests.'); }
  }, [type, status]);
  useEffect(() => { load(); }, [load]);

  const clearFilters = () => {
    setType(''); setStatus(''); setDraftType(''); setDraftStatus('');
  };
  const activeFilterItems = [
    ['type', 'Request type', type ? ({ wholeScheduleSwap: 'Whole-schedule swap', slotChange: 'Slot change' }[type] || type) : ''],
    ['status', 'Status', status]
  ].filter(([, , value]) => value).map(([key, label, value]) => ({
    key, label, value,
    onRemove: () => {
      if (key === 'type') { setType(''); setDraftType(''); }
      if (key === 'status') { setStatus(''); setDraftStatus(''); }
    }
  }));

  const withdraw = async (request) => {
    requestConfirmation({ action: 'withdraw', itemName: request.typeLabel.toLowerCase(), successMessage: 'Request withdrawn.', onConfirm: async () => {
      setBusy(true); setMessage('');
      try {
        const endpoint = request.type === 'slotChange'
          ? `${base}/slot-change-requests/${request.id}/withdraw`
          : `${base}/swap-requests/${request.id}/withdraw`;
        await studentsApi.patch(endpoint);
        setSelected(null); setMessage('Request withdrawn.'); await load();
      } catch (error) { const text = error.response?.data?.message || 'Unable to withdraw the request.'; setMessage(text); throw new Error(text); }
      finally { setBusy(false); }
    } });
  };

  return <section className={`schedule-workspace scheduling-requests-page${embedded ? ' scheduling-requests-embedded' : ''}`}>
    {!embedded && <div className="admin-heading"><div><span className="admin-eyebrow">STUDENT PORTAL</span><h2>My Requests</h2></div></div>}
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="filter-menu-toolbar"><FilterMenu title="Filter my requests" activeFilters={activeFilterItems} onClear={clearFilters} onApply={() => { setType(draftType); setStatus(draftStatus); }}>
      <section className="filter-menu-section"><h3>Request</h3><label className="admin-field">Request type<select value={draftType} onChange={(event) => setDraftType(event.target.value)}><option value="">All scheduling requests</option><option value="wholeScheduleSwap">Whole-schedule swap</option><option value="slotChange">Slot change</option></select></label></section>
      <section className="filter-menu-section"><h3>Status</h3><label className="admin-field">Status<select value={draftStatus} onChange={(event) => setDraftStatus(event.target.value)}><option value="">All statuses</option><option value="Pending">Pending</option><option value="Accepted">Accepted</option><option value="Rejected">Rejected</option><option value="Withdrawn">Withdrawn</option><option value="Completed">Completed</option><option value="Expired">Expired</option></select></label></section>
    </FilterMenu><span className="slot-change-result-count">{requests.length} requests</span></div>
    <ActiveFilterChips filters={activeFilterItems} />
    <section className="admin-card scheduling-request-results">
      <div className="admin-table-wrap scheduling-request-table-wrap"><table className="admin-table scheduling-request-table" aria-label="My scheduling requests"><thead><tr><th>Request type</th><th>Submitted</th><th>Term</th><th>Request details</th><th>Status</th><th>Response</th><th>Actions</th></tr></thead><tbody>
        {requests.map((request) => { const label = statusLabel(request); return <tr key={`${request.type}-${request.id}`}>
          <td data-label="Request type"><strong>{request.typeLabel}</strong></td>
          <td data-label="Submitted">{request.submittedAt ? new Date(request.submittedAt).toLocaleString() : '—'}</td>
          <td data-label="Term">{request.term || '—'}</td>
          <td data-label="Request details">{request.type === 'slotChange' ? <>{request.details.courseCode} · {request.details.componentType}<br /><small>{slotText(request.details.currentSlot)}</small></> : <>Current group {request.details.currentGroup}<br /><small>Desired: {request.details.desiredGroups?.join(', ') || '—'}</small></>}</td>
          <td data-label="Status"><span className={`scheduling-request-status is-${statusClass(label)}`}>{label}</span></td>
          <td data-label="Response">{request.response ? <>{request.response.note || (request.status === 'Completed' ? 'Swap completed' : '—')}<br /><small>{request.response.by ? `${request.response.by}${request.response.role ? ` · ${request.response.role}` : ''} · ` : ''}{request.response.at ? new Date(request.response.at).toLocaleString() : ''}</small>{request.response.replacementSlot && <><br /><small>Replacement: {slotText(request.response.replacementSlot)}</small></>}</> : '—'}</td>
          <td data-label="Actions"><span className="scheduling-request-row-actions"><button type="button" className="admin-secondary" onClick={(event) => { previewReturnFocusRef.current = event.currentTarget; setSelected(request); }}>Details</button>{request.canWithdraw && <button type="button" className="admin-secondary request-withdraw-action" disabled={busy} onClick={() => withdraw(request)}>Withdraw</button>}</span></td>
        </tr>; })}
        {!requests.length && <tr className="scheduling-request-empty-row"><td colSpan="7">No scheduling requests match these filters.</td></tr>}
      </tbody></table></div>
    </section>
    {selected && <div className="scheduling-request-overlay" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
      <section ref={requestDetailsRef} tabIndex={-1} className="admin-card scheduling-request-details" role="dialog" aria-modal="true" aria-labelledby="scheduling-request-detail-title">
        <button type="button" className="scheduling-request-close" aria-label="Close details" onClick={() => setSelected(null)}>×</button>
        <span className="admin-eyebrow">REQUEST DETAILS</span><h3 id="scheduling-request-detail-title">{selected.typeLabel}</h3>
        <p><strong>Submitted:</strong> {selected.submittedAt ? new Date(selected.submittedAt).toLocaleString() : '—'} · <strong>Term:</strong> {selected.term || '—'}</p>
        {selected.type === 'slotChange' ? <><p><strong>Course:</strong> {selected.details.courseCode} · {selected.details.courseName}</p><p><strong>Component:</strong> {selected.details.componentType}</p><p><strong>Current slot:</strong> {slotText(selected.details.currentSlot)}</p><p><strong>Preference:</strong> {selected.details.preferenceNote || 'None provided'}</p></> : <><p><strong>Current group:</strong> {selected.details.currentGroup}</p><p><strong>Desired groups:</strong> {selected.details.desiredGroups?.join(', ') || '—'}</p>{selected.status === 'Completed' && <p><strong>Completed destination group:</strong> {selected.details.completedGroup || 'Unavailable for older requests'}</p>}<p><strong>Expires:</strong> {selected.details.expiresAt ? new Date(selected.details.expiresAt).toLocaleString() : '—'}</p><button type="button" className="admin-secondary" onClick={() => { setSchedulePreview({ entries: selected.details.currentSchedule || [], term: { name: selected.term || '' } }); setSelected(null); }}>View Schedule</button></>}
        {selected.response && <div className="scheduling-request-response"><strong>Response</strong><p>{selected.response.note || '—'}</p>{selected.response.by && <small>{selected.response.by}{selected.response.role ? ` · ${selected.response.role}` : ''}</small>}</div>}
        <button type="button" className="admin-secondary" onClick={() => setSelected(null)}>Close</button>
      </section>
    </div>}
    {schedulePreview && <SchedulePreviewModal schedule={schedulePreview} title="Saved schedule" returnFocusRef={previewReturnFocusRef} onClose={() => setSchedulePreview(null)} />}
  </section>;
}
