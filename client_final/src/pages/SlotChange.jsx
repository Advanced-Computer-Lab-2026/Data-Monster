import React, { useCallback, useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';
import SlotChangeRequestsPanel from './SlotChangeRequestsPanel.jsx';

export default function SlotChange({ user }) {
  const studentId = user.studentId || user._id;
  const [schedule, setSchedule] = useState(null);
  const [message, setMessage] = useState('Loading schedule…');
  const [preferenceNote, setPreferenceNote] = useState('');
  const [requestingEntry, setRequestingEntry] = useState('');
  const [requestRefreshKey, setRequestRefreshKey] = useState(0);

  const loadSchedule = useCallback(async () => {
    try {
      const { data } = await studentsApi.get('/me/schedule');
      setSchedule(data.schedule);
      setMessage('');
    } catch (error) {
      setSchedule(null);
      setMessage(error.response?.data?.message || 'Unable to load your schedule.');
    }
  }, []);
  useEffect(() => { loadSchedule(); }, [loadSchedule]);

  const submit = async (entry) => {
    const key = `${entry.courseId}:${entry.slot._id}`;
    setRequestingEntry(key);
    setMessage('');
    try {
      await studentsApi.post(`/${encodeURIComponent(studentId)}/schedule/slot-change-requests`, {
        termId: schedule.term._id,
        courseId: entry.courseId,
        componentType: entry.slot.type,
        currentSlotId: entry.slot._id,
        preferenceNote,
      });
      setPreferenceNote('');
      await loadSchedule();
      setRequestRefreshKey((current) => current + 1);
      setMessage('Slot change request submitted. Your assigned schedule has not changed.');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to submit the slot change request.');
    } finally { setRequestingEntry(''); }
  };

  return <section className="schedule-workspace slot-change-page">
    <div className="admin-heading"><div><span className="admin-eyebrow">STUDENT PORTAL</span><h2>Slot Change</h2></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    {schedule && <section className="admin-card slot-change-submit-card">
      <div className="registered-courses-card-heading"><div><h3>Request a slot change</h3><span>{schedule.term?.name || ''}</span></div></div>
      {['readyForStudentReview', 'processed'].includes(schedule.status) ? <>
        <label className="admin-field slot-change-note">Optional preference note<input maxLength={500} value={preferenceNote} onChange={(event) => setPreferenceNote(event.target.value)} placeholder="Preferred group or day" /></label>
        <div className="admin-table-wrap"><table className="admin-table registered-course-table"><thead><tr><th>Course</th><th>Session</th><th>Current time</th><th>Room</th><th>Action</th></tr></thead><tbody>
          {schedule.entries.map((entry) => {
            const key = `${entry.courseId}:${entry.slot._id}`;
            const isPending = (schedule.slotChangeRequests || []).some((request) => request.status === 'pending' && String(request.course) === String(entry.courseId) && request.componentType === entry.slot.type);
            return <tr key={key}><td><strong>{entry.courseCode}</strong><span className="registered-course-name">{entry.courseName}</span></td><td>{entry.slot.type}</td><td>{entry.slot.day} · {entry.slot.startTime}–{entry.slot.endTime}</td><td>{entry.slot.room || '—'}</td><td><button type="button" className="admin-secondary" disabled={!!requestingEntry || isPending} onClick={() => submit(entry)}>{requestingEntry === key ? 'Submitting…' : isPending ? 'Request pending' : 'Request change'}</button></td></tr>;
          })}
          {!schedule.entries.length && <tr><td colSpan="5">No course sessions are available on this schedule.</td></tr>}
        </tbody></table></div>
      </> : <p>Requests are available after your advisor completes your advising schedule.</p>}
    </section>}
    <SlotChangeRequestsPanel mode="student" studentId={studentId} refreshKey={requestRefreshKey} />
  </section>;
}
