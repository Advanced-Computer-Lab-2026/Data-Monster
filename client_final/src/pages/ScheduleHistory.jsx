import React, { useCallback, useEffect, useState } from 'react';
import { schedulesApi } from '../services/api.js';

const date = (value) => value ? new Date(value).toLocaleString() : '—';
export default function ScheduleHistory() {
  const [history, setHistory] = useState([]);
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    try { const { data } = await schedulesApi.get('/history'); setHistory(data.history || []); setMessage(''); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load schedule history.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">AUDIT HISTORY</span><h2>Advising schedule history</h2><p>Automatically recorded processing and reopening actions for advising students.</p></div><button className="admin-secondary" onClick={load}>Refresh</button></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="admin-card admin-table-wrap"><table className="admin-table"><thead><tr><th>Student ID</th><th>Action</th><th>Schedule version</th><th>Staff member</th><th>Role</th><th>Date and time</th><th>Reopening reason</th></tr></thead><tbody>
      {history.map((entry) => <tr key={`${entry._id}`}><td>{entry.studentId}</td><td>{entry.action}</td><td>{entry.scheduleVersion}</td><td>{entry.staffName}<br />{entry.staffEmail}</td><td>{entry.staffRole}</td><td>{date(entry.occurredAt)}</td><td>{entry.reopeningReason || '—'}</td></tr>)}
      {!history.length && <tr><td colSpan="7">No advising schedule processing history is recorded.</td></tr>}
    </tbody></table></div>
  </section>;
}
