import React, { useCallback, useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import SchedulePreviewModal from '../components/SchedulePreviewModal.jsx';

const slotSignature = (entry) => {
  const rawType = String(entry.slot?.type || '').toLowerCase();
  const type = rawType === 'tut' ? 'tutorial' : rawType === 'laboratory' ? 'lab' : rawType;
  return [entry.courseCode, type].join('|');
};
const groupHeading = (value = '') => String(value || '');

function compareSchedules(currentEntries = [], destinationEntries = []) {
  const destinationBySession = new Map(destinationEntries.map((entry) => [slotSignature(entry), entry]));
  const currentSignatures = new Set(currentEntries.map(slotSignature));
  const currentChanges = currentEntries.flatMap((current) => {
    const destination = destinationBySession.get(slotSignature(current));
    if (!destination) return [{ key: slotSignature(current), label: `${current.courseCode} ${current.slot?.type || 'session'} is not in the destination schedule.` }];
    const from = current.slot || {};
    const to = destination.slot || {};
    const same = ['day', 'startTime', 'endTime', 'room'].every((key) => String(from[key] || '') === String(to[key] || ''));
    if (same) return [];
    const time = (slot) => `${slot.day || 'Day TBD'} ${slot.startTime || ''}${slot.endTime ? `–${slot.endTime}` : ''}`;
    return [{ key: slotSignature(current), label: `${current.courseCode} ${current.slot?.type || 'session'}: ${time(from)} → ${time(to)}${from.room && to.room && from.room !== to.room ? ` · room ${from.room} → ${to.room}` : ''}` }];
  });
  const addedChanges = destinationEntries
    .filter((entry) => !currentSignatures.has(slotSignature(entry)))
    .map((entry) => ({ key: `added-${slotSignature(entry)}`, label: `${entry.courseCode} ${entry.slot?.type || 'session'} is added to the destination schedule.` }));
  return [...currentChanges, ...addedChanges];
}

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
  const [clockNow, setClockNow] = useState(0);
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

  const swapDeadline = schedule?.term?.wholeScheduleSwapDeadline ? new Date(schedule.term.wholeScheduleSwapDeadline) : null;
  const swapDeadlineTime = swapDeadline?.getTime() || 0;
  useEffect(() => {
    if (!swapDeadlineTime) return undefined;
    const timer = window.setTimeout(() => setClockNow(Date.now()), Math.max(0, swapDeadlineTime - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [swapDeadlineTime]);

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

  const showPreview = (title, data) => setPreview({ title, schedule: data });
  const deadlinePassed = Boolean(swapDeadlineTime && clockNow >= swapDeadlineTime);
  return <section className="schedule-workspace scheduling-requests-page">
    <div className="admin-heading"><div><h2>Schedule Swap</h2></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    {schedule && <section className="admin-card swap-section-card">
      <div className="swap-section-heading"><div><span className="swap-current-line">{schedule.term?.name || 'Current term'} · Current group: <strong>{groupHeading(currentGroup) || '—'}</strong></span><p>{deadlinePassed ? 'The whole-schedule swap request deadline has passed.' : <>Choose one or more matching groups to request a full schedule change.{swapDeadline ? ` Requests close ${swapDeadline.toLocaleString()}.` : ''}</>}</p></div></div>
      {options.length ? <>
        <div className="swap-destination-list">{options.map((option) => {
          const isSelected = selectedGroups.includes(option.destinationGroupNumber);
          const changes = compareSchedules(schedule.entries || [], option.entries || []);
          return <article className={`swap-destination-card${isSelected ? ' is-selected' : ''}`} key={option.templateId}>
            <div className="swap-destination-summary"><div className="swap-destination-title"><strong>{groupHeading(option.destinationGroupNumber)}</strong><span className="swap-course-match">Same registered courses</span></div><p className="swap-difference-heading">{changes.length ? `${changes.length} ${changes.length === 1 ? 'schedule change' : 'schedule changes'}` : 'Class times and rooms match your current schedule'}</p>{changes.length > 0 && <ul className="swap-difference-list">{changes.slice(0, 3).map((change) => <li key={change.key}>{change.label}</li>)}</ul>}{changes.length > 3 && <span className="swap-difference-more">+{changes.length - 3} more schedule changes</span>}</div>
            <div className="swap-card-actions">
              <button type="button" className="admin-secondary" onClick={() => showPreview(`Group ${groupHeading(option.destinationGroupNumber)} weekly schedule`, { entries: option.entries, term: option.term || schedule.term })}>View full weekly schedule</button>
              <button type="button" className={isSelected ? 'admin-secondary' : 'admin-primary'} aria-pressed={isSelected} disabled={busy || deadlinePassed} onClick={() => setSelectedGroups((current) => isSelected ? current.filter((group) => group !== option.destinationGroupNumber) : [...current, option.destinationGroupNumber])}>{isSelected ? 'Remove from request' : deadlinePassed ? 'Deadline passed' : 'Request this group'}</button>
            </div>
          </article>;
        })}</div>
        {selectedGroups.length > 0 && <div className="swap-request-summary"><strong>Requested change</strong><span>{groupHeading(currentGroup) || '—'} → {selectedGroups.map(groupHeading).join(' or ')}</span><button className="admin-primary" type="button" onClick={submit} disabled={busy || deadlinePassed || history.some((item) => item.status === 'Open')}>{history.some((item) => item.status === 'Open') ? 'Request already pending' : deadlinePassed ? 'Deadline passed' : 'Submit swap request'}</button></div>}
      </> : <p>No eligible destination group is available for this term.</p>}
    </section>}
    {schedule && <section className="admin-card">
      <h3>Open requests you can complete</h3>
      {openRequests.length ? <div className="swap-destination-list">{openRequests.map((request) => <article className="swap-open-request" key={request.id}>
        <div><div className="swap-open-request-title"><strong>{groupHeading(request.currentGroup)} → {request.desiredGroups?.map(groupHeading).join(' or ')}</strong><span className="swap-history-status status-open">Pending</span></div><span>{request.term?.name || schedule.term?.name || ''}</span></div>
        <div className="swap-card-actions"><button type="button" className="admin-secondary" onClick={() => showPreview(`${groupHeading(request.currentGroup)} timetable`, { entries: request.currentSchedule, term: request.term || schedule.term })}>Review current timetable</button><button type="button" className="admin-primary" disabled={busy} onClick={() => complete(request.id)}>Complete swap</button></div>
      </article>)}</div> : <p>No open request currently matches your term, current group, processed schedule, and registered courses.</p>}
    </section>}
    <section className="admin-card swap-history-card">
      <div className="swap-history-heading"><div><h3>My swap history <span className="swap-history-count">{history.length} {history.length === 1 ? 'request' : 'requests'}</span></h3></div></div>
      {history.length ? <div className="swap-history-grid">{history.map((request) => <article className="swap-history-entry" key={request.id}>
        <div className="swap-history-entry-heading"><div><strong>{request.term?.name || 'Schedule swap'}</strong><time>{request.createdAt ? new Date(request.createdAt).toLocaleString() : 'Date unavailable'}</time></div><span className={`swap-history-status status-${String(request.status || '').toLowerCase()}`}>{request.status === 'Open' ? 'Pending' : request.status}</span></div>
        <div className="swap-history-route"><span><small>Current group</small><strong>{request.currentGroup || '—'}</strong></span><span className="swap-history-arrow" aria-hidden="true">→</span><span><small>Requested groups</small><strong>{request.desiredGroups?.join(', ') || '—'}</strong></span></div>
        {request.status === 'Completed' && <div className="swap-completed-destination"><small>Completed destination group</small><strong>{request.completedGroup || 'Unavailable for older requests'}</strong></div>}
        <div className="swap-history-actions"><button type="button" className="admin-secondary" onClick={() => showPreview('Saved request timetable', { entries: request.currentSchedule, term: request.term })}>Open saved timetable</button>{request.status === 'Open' && <button className="admin-remove" type="button" disabled={busy} onClick={() => withdraw(request.id)}>Withdraw request</button>}</div>
      </article>)}</div> : <div className="swap-history-empty">You have not submitted a swap request.</div>}
    </section>
    {preview && <SchedulePreviewModal schedule={preview.schedule} title={preview.title} onClose={closePreview} />}
  </section>;
}
