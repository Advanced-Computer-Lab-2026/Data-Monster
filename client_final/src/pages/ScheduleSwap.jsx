import React, { useCallback, useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import SchedulePreviewModal from '../components/SchedulePreviewModal.jsx';

export default function ScheduleSwap({ user }) {
  const { requestConfirmation } = useConfirmation();
  const studentId = user.studentId || user._id;
  const path = `/${encodeURIComponent(studentId)}/schedule`;
  const [schedule, setSchedule] = useState(null);
  const [currentGroup, setCurrentGroup] = useState('');
  const [options, setOptions] = useState([]);
  const [history, setHistory] = useState([]);
  const [openRequests, setOpenRequests] = useState([]);
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState('Loading your schedule…');
  const [busy, setBusy] = useState(false);
  const closePreview = useCallback(() => setPreview(null), []);

  const load = useCallback(async () => {
    try {
      const historyResult = await studentsApi.get(`${path}/swap-requests`);
      setHistory(historyResult.data.requests || []);
      let scheduleResult;
      try { scheduleResult = await studentsApi.get('/me/schedule'); }
      catch (error) {
        setSchedule(null); setOptions([]); setOpenRequests([]);
        setMessage(error.response?.data?.message || 'A processed schedule is required to submit or complete a swap. Your request history remains available below.');
        return;
      }
      const { data } = scheduleResult;
      setSchedule(data.schedule);
      const [optionsResult, openResult] = await Promise.all([
        studentsApi.get(`${path}/swap-options`, { params: { termId: data.schedule?.term?._id } }),
        studentsApi.get(`${path}/swap-requests/open`, { params: { termId: data.schedule?.term?._id } }),
      ]);
      setOptions(optionsResult.data.options || []);
      setCurrentGroup(optionsResult.data.currentGroupNumber || '');
      setOpenRequests(openResult.data.requests || []);
      setMessage('');
    } catch (error) {
      setOptions([]); setOpenRequests([]);
      setMessage(error.response?.data?.message || 'Your processed schedule is not available for schedule swaps yet.');
    }
  }, [path]);

  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    setBusy(true); setMessage('');
    try {
      await studentsApi.post(`${path}/swap-requests`, { termId: schedule.term._id, desiredGroups: selectedGroups });
      setSelectedGroups([]); setMessage('Whole-schedule swap request submitted.'); await load();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to submit the swap request.'); }
    finally { setBusy(false); }
  };
  const complete = async (requestId) => {
    setBusy(true); setMessage('');
    try { await studentsApi.post(`${path}/swap-requests/${requestId}/complete`); setMessage('Whole-schedule swap completed.'); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to complete the swap request.'); }
    finally { setBusy(false); }
  };
  const withdraw = async (requestId) => {
    requestConfirmation({ action: 'withdraw', itemName: 'whole-schedule swap request', successMessage: 'Whole-schedule swap request withdrawn.', onConfirm: async () => {
      setBusy(true); setMessage('');
      try { await studentsApi.patch(`${path}/swap-requests/${requestId}/withdraw`); setMessage('Whole-schedule swap request withdrawn.'); await load(); }
      catch (error) { const text = error.response?.data?.message || 'Unable to withdraw the swap request.'; setMessage(text); throw new Error(text); }
      finally { setBusy(false); }
    } });
  };

  const showPreview = (title, data, group = null) => setPreview({ title, schedule: data, group });
  const choosePreviewGroup = () => {
    if (!preview?.group) return closePreview();
    setSelectedGroups((current) => current.includes(preview.group)
      ? current.filter((group) => group !== preview.group)
      : [...current, preview.group]);
    closePreview();
  };

  return <section className="schedule-workspace scheduling-requests-page">
    <div className="admin-heading"><div><span className="admin-eyebrow">STUDENT PORTAL</span><h2>Schedule Swap</h2></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    {schedule && <section className="admin-card swap-section-card">
      <div className="swap-section-heading"><div><h3>Request a whole-schedule swap</h3><p>Current group: <strong>{currentGroup || 'Your assigned group'}</strong> · {schedule.term?.name || ''}</p></div><button type="button" className="admin-secondary" onClick={() => showPreview('My current schedule', schedule)}>View My Schedule</button></div>
      {options.length ? <>
        <div className="swap-destination-list">{options.map((option) => {
          const isSelected = selectedGroups.includes(option.destinationGroupNumber);
          return <article className={`swap-destination-card${isSelected ? ' is-selected' : ''}`} key={option.templateId}>
            <div><strong>Group {option.destinationGroupNumber}</strong><span>{isSelected ? 'Selected for this request' : 'Matching schedule available'}</span></div>
            <div className="swap-card-actions">
              <button type="button" className="admin-secondary" onClick={() => showPreview(`Group ${option.destinationGroupNumber} schedule`, { entries: option.entries, term: schedule.term }, option.destinationGroupNumber)}>View Schedule</button>
              <button type="button" className={isSelected ? 'admin-primary' : 'admin-secondary'} aria-pressed={isSelected} onClick={() => setSelectedGroups((current) => isSelected ? current.filter((group) => group !== option.destinationGroupNumber) : [...current, option.destinationGroupNumber])}>{isSelected ? 'Selected' : 'Select'}</button>
            </div>
          </article>;
        })}</div>
        <button className="admin-primary" type="button" onClick={submit} disabled={busy || !selectedGroups.length || history.some((item) => item.status === 'Open')}>{history.some((item) => item.status === 'Open') ? 'An open request already exists' : 'Submit swap request'}{selectedGroups.length > 0 && !history.some((item) => item.status === 'Open') ? ` · ${selectedGroups.length} selected` : ''}</button>
      </> : <p>No eligible destination group is available for this term.</p>}
    </section>}
    {schedule && <section className="admin-card">
      <h3>Open requests you can complete</h3>
      {openRequests.length ? <div className="swap-destination-list">{openRequests.map((request) => <article className="swap-open-request" key={request.id}>
        <div><strong>Current group {request.currentGroup} · Wants group {request.desiredGroups?.join(', ')}</strong><span>{request.term?.name || schedule.term?.name || ''}</span></div>
        <div className="swap-card-actions"><button type="button" className="admin-secondary" onClick={() => showPreview(`Group ${request.currentGroup} schedule`, { entries: request.currentSchedule, term: request.term || schedule.term })}>View Schedule</button><button type="button" className="admin-primary" disabled={busy} onClick={() => complete(request.id)}>Complete swap</button></div>
      </article>)}</div> : <p>No open request currently matches your term, current group, processed schedule, and registered courses.</p>}
    </section>}
    <section className="admin-card swap-history-card">
      <div className="swap-history-heading"><div><h3>My swap history</h3><p>{history.length} {history.length === 1 ? 'request' : 'requests'}</p></div></div>
      {history.length ? <div className="swap-history-grid">{history.map((request) => <article className="swap-history-entry" key={request.id}>
        <div className="swap-history-entry-heading"><div><strong>{request.term?.name || 'Schedule swap'}</strong><time>{request.createdAt ? new Date(request.createdAt).toLocaleString() : 'Date unavailable'}</time></div><span className={`swap-history-status status-${String(request.status || '').toLowerCase()}`}>{request.status}</span></div>
        <div className="swap-history-route"><span><small>Current group</small><strong>{request.currentGroup || '—'}</strong></span><span className="swap-history-arrow" aria-hidden="true">→</span><span><small>Requested groups</small><strong>{request.desiredGroups?.join(', ') || '—'}</strong></span></div>
        <div className="swap-history-actions"><button type="button" className="admin-secondary" onClick={() => showPreview('Saved schedule', { entries: request.currentSchedule, term: request.term })}>View Schedule</button>{request.status === 'Open' && <button className="admin-remove" type="button" disabled={busy} onClick={() => withdraw(request.id)}>Withdraw request</button>}</div>
      </article>)}</div> : <div className="swap-history-empty">You have not submitted a swap request.</div>}
    </section>
    {preview && <SchedulePreviewModal schedule={preview.schedule} title={preview.title} onClose={closePreview} onSelect={preview.group ? choosePreviewGroup : undefined} selected={preview.group ? selectedGroups.includes(preview.group) : false} />}
  </section>;
}
