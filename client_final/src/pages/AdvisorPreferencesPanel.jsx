import React, { useCallback, useEffect, useState } from 'react';
import { preferencesApi } from '../services/api.js';
import { KIND_LABELS, describeItem } from './SchedulingPreferences.jsx';

// Req 58: advisors / coordinators see an advising student's latest preferences
// (priority order + last update time) while creating or updating the draft schedule.
export default function AdvisorPreferencesPanel({ student = null, termId = '' }) {
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');

  const studentKey = student?.id || '';
  const load = useCallback(async () => {
    if (!studentKey || !termId) { setResult(null); return; }
    setMessage('');
    try {
      const { data } = await preferencesApi.get(`/students/${encodeURIComponent(studentKey)}`, { params: { termId } });
      setResult(data);
    } catch (error) { setResult(null); setMessage(error.response?.data?.message || 'Unable to load preferences.'); }
  }, [studentKey, termId]);
  useEffect(() => {
    load();
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') load(); };
    const interval = window.setInterval(refreshWhenVisible, 5000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [load]);

  return <section className="admin-card">
    <h3>Student scheduling preferences</h3>
    {message && <div className="admin-message" role="status">{message}</div>}
    {!student && <p>Select an advising student above to review preferences.</p>}
    {result && <>
      <p><strong>{result.message}</strong></p>
      {result.submitted && <>
      <p>Last updated: {new Date(result.preferences.lastUpdatedAt).toLocaleString()}</p>
      {result.preferences.items.length > 0 ? <div className="admin-table-wrap"><table className="admin-table advisor-preferences-table"><thead><tr><th>Priority</th><th>Type</th><th>Preference</th></tr></thead><tbody>{result.preferences.items.map((item) => <tr key={item.priority}><td>{item.priority}</td><td>{KIND_LABELS[item.kind]}</td><td>{describeItem(item)}</td></tr>)}</tbody></table></div> : <p>The student submitted no ranked preferences.</p>}
      {result.preferences.note && <div className="advisor-student-note"><strong>Student note</strong><p>{result.preferences.note}</p></div>}
      </>}
    </>}
  </section>;
}
