import React, { useCallback, useEffect, useState } from 'react';
import { preferencesApi, studentsApi } from '../services/api.js';
import { KIND_LABELS, describeItem } from './SchedulingPreferences.jsx';

// Req 58: advisors / coordinators see an advising student's latest preferences
// (priority order + last update time) while creating or updating the draft schedule.
export default function AdvisorPreferencesPanel() {
  const [students, setStudents] = useState([]);
  const [terms, setTerms] = useState([]);
  const [studentKey, setStudentKey] = useState('');
  const [termId, setTermId] = useState('');
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    if (!detailsOpen) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setDetailsOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [detailsOpen]);

  useEffect(() => {
    Promise.all([studentsApi.get('/advising-roster'), preferencesApi.get('/terms')])
      .then(([roster, termData]) => {
        setStudents(roster.data.students); setStudentKey(roster.data.students[0]?.id || '');
        setTerms(termData.data.terms); setTermId(termData.data.terms[0]?.id || '');
      })
      .catch((error) => setMessage(error.response?.data?.message || 'Unable to load students or terms.'));
  }, []);

  const load = useCallback(async () => {
    if (!studentKey || !termId) return;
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
    <p>Check these before creating or updating a student's draft schedule.</p>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="schedule-viewer-controls">
      <label className="admin-field">Advising student<select value={studentKey} onChange={(e) => setStudentKey(e.target.value)}>{students.map((s) => <option key={s.id} value={s.id}>{s.fullName} · {s.studentId}</option>)}</select></label>
      <label className="admin-field">Term<select value={termId} onChange={(e) => setTermId(e.target.value)}>{terms.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.academicYear}</option>)}</select></label>
    </div>
    {result && <>
      <p><strong>{result.message}</strong></p>
      {result.submitted && <>
        <p>{result.preferences.items.length} ranked preference{result.preferences.items.length === 1 ? '' : 's'} · Updated {new Date(result.preferences.lastUpdatedAt).toLocaleString()}</p>
        <button type="button" className="admin-secondary" onClick={() => setDetailsOpen(true)}>View preferences</button>
      </>}
    </>}
    {detailsOpen && result?.submitted && <div className="advisor-info-modal-overlay" role="presentation" onClick={() => setDetailsOpen(false)}><section className="admin-card advisor-info-modal" role="dialog" aria-modal="true" aria-labelledby="advisor-preferences-title" onClick={(event) => event.stopPropagation()}>
      <header className="advisor-info-modal-heading"><div><span className="admin-eyebrow">ADVISING</span><h3 id="advisor-preferences-title">Student scheduling preferences</h3><p>{students.find((student) => String(student.id) === String(studentKey))?.fullName || 'Selected student'} · {terms.find((term) => String(term.id) === String(termId))?.name || 'Selected term'}</p></div><button type="button" className="slot-change-modal-close" aria-label="Close preferences" onClick={() => setDetailsOpen(false)}>×</button></header>
      <p>Last updated: {new Date(result.preferences.lastUpdatedAt).toLocaleString()}</p>
      {result.preferences.items.length > 0 ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Priority</th><th>Type</th><th>Preference</th></tr></thead><tbody>{result.preferences.items.map((item) => <tr key={item.priority}><td>{item.priority}</td><td>{KIND_LABELS[item.kind]}</td><td>{describeItem(item)}</td></tr>)}</tbody></table></div> : <p>The student submitted no ranked preferences.</p>}
      {result.preferences.note && <div className="advisor-student-note"><strong>Student note</strong><p>{result.preferences.note}</p></div>}
    </section></div>}
  </section>;
}
