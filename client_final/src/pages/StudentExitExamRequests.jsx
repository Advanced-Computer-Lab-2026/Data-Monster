import React, { useCallback, useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';

export default function StudentExitExamRequests() {
  const [requests, setRequests] = useState([]);
  const [eligibleCourses, setEligibleCourses] = useState([]);
  const [courseCode, setCourseCode] = useState('');
  const [details, setDetails] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const { data } = await studentsApi.get('/action-requests/me');
      setRequests(data.requests || []);
      setEligibleCourses(data.eligibleCourses || []);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load exit-exam requests.');
    }
  }, []);
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      await studentsApi.post('/action-requests/me', { relatedId: courseCode.trim(), details: details.trim() });
      setCourseCode(''); setDetails(''); setMessage('Exit-exam request submitted.');
      await load();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to submit your request.');
    } finally { setBusy(false); }
  };

  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">STUDENT SERVICES</span><h2>Exit-exam request</h2><p>Choose a course from your completed transcript. You can follow the Coordinator’s decision below.</p></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <form className="admin-card admin-form" onSubmit={submit}>
      <h3>New request</h3>
      <div className="admin-form-grid">
        <label className="admin-field">Completed course<select required value={courseCode} onChange={(event) => setCourseCode(event.target.value)}><option value="">Select a completed course</option>{eligibleCourses.map((course) => <option key={course.code} value={course.code}>{course.code} · {course.name}</option>)}</select></label>
        {eligibleCourses.length === 0 && <p className="admin-hint">No completed courses were found on your transcript, so an exit-exam request cannot be submitted.</p>}
        <label className="admin-field" style={{ gridColumn: '1 / -1' }}>Reason<textarea rows="4" maxLength={3000} required value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Explain why you are requesting an exit exam." /></label>
      </div>
      <button className="admin-primary" disabled={busy || !courseCode || !details.trim() || eligibleCourses.length === 0}>{busy ? 'Submitting…' : 'Submit request'}</button>
    </form>
    <div className="admin-card"><h3>Your requests</h3><div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>Course</th><th>Submitted</th><th>Status</th><th>Coordinator response</th><th>Decided by</th><th>Reason submitted</th></tr></thead>
      <tbody>{requests.map((request) => <tr key={request._id}><td>{request.relatedId || '—'}</td><td>{request.createdAt ? new Date(request.createdAt).toLocaleString() : '—'}</td><td>{request.status}</td><td>{request.decisionNote || 'No response recorded yet'}</td><td>{request.decidedByName ? `${request.decidedByName} · ${request.decidedByEmail || ''}` : '—'}</td><td>{request.details}</td></tr>)}
        {!requests.length && <tr><td colSpan="6">No exit-exam requests yet.</td></tr>}</tbody>
    </table></div></div>
  </section>;
}
