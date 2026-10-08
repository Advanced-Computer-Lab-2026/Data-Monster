import React, { useCallback, useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';

// Req 55 (view transcript by academic year) and Req 56 (download as PDF).
// Advising students see their own transcript; advisors/coordinators pick a student.
export default function Transcript({ user }) {
  const isStudent = user.role === 'advisingStudent';
  const [roster, setRoster] = useState([]);
  const [studentKey, setStudentKey] = useState(isStudent ? user.id : '');
  const [years, setYears] = useState([]);
  const [year, setYear] = useState('');
  const [transcript, setTranscript] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isStudent) return;
    studentsApi.get('/advising-roster')
      .then(({ data }) => { setRoster(data.students); setStudentKey(data.students[0]?.id || ''); })
      .catch((error) => setMessage(error.response?.data?.message || 'Unable to load students.'));
  }, [isStudent]);

  const load = useCallback(async (selectedYear) => {
    if (!studentKey) return;
    setBusy(true); setMessage('');
    try {
      const { data } = await studentsApi.get(`/${encodeURIComponent(studentKey)}/transcript`, { params: selectedYear ? { academicYear: selectedYear } : {} });
      setYears(data.academicYears); setYear(data.academicYear); setTranscript(data);
    } catch (error) {
      setTranscript(null); setYears(error.response?.data?.academicYears || []);
      setMessage(error.response?.data?.message || 'Unable to load the transcript.');
    } finally { setBusy(false); }
  }, [studentKey]);

  useEffect(() => { setYear(''); setTranscript(null); load(''); }, [load]);

  const download = async () => {
    setMessage('');
    try {
      const response = await studentsApi.get(`/${encodeURIComponent(studentKey)}/transcript/pdf`, { params: { academicYear: year }, responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `transcript-${transcript?.student?.studentId || 'student'}-${year.replace('/', '-')}.pdf`;
      document.body.appendChild(link); link.click(); link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      let text = 'Unable to download the transcript.';
      try { text = JSON.parse(await error.response.data.text()).message || text; } catch { /* keep default */ }
      setMessage(text);
    }
  };

  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">ACADEMIC RECORD</span><h2>Transcript</h2><p>Select an attended academic year to view its Winter, Spring and Summer results, including makeup exams.</p></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="admin-card">
      <div className="schedule-viewer-controls">
        {!isStudent && <label className="admin-field">Student<select value={studentKey} onChange={(e) => setStudentKey(e.target.value)}>{roster.map((s) => <option key={s.id} value={s.id}>{s.fullName} · {s.studentId}</option>)}</select></label>}
        <label className="admin-field">Academic year<select value={year} onChange={(e) => { setYear(e.target.value); load(e.target.value); }} disabled={!years.length}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <button type="button" className="admin-primary" onClick={download} disabled={!transcript || busy}>Download PDF</button>
      </div>
      {busy && <p>Loading transcript…</p>}
      {transcript && <>
        <h3>{transcript.student.fullName} · {transcript.student.studentId}</h3>
        <p>{transcript.student.faculty} / {transcript.student.major} · Academic year {transcript.academicYear}</p>
        {transcript.seasons.map(({ season, results }) => <section key={season} className="history-section">
          <h4>{season}</h4>
          <div className="admin-table-wrap"><table className="admin-table">
            <thead><tr><th>Code</th><th>Course</th><th>Hours</th><th>Result type</th><th>Grade</th></tr></thead>
            <tbody>{results.map((r, i) => <tr key={`${r.courseCode}-${r.attempt}-${i}`}><td>{r.courseCode}</td><td>{r.courseName}</td><td>{r.creditHours}</td><td>{r.attemptLabel}</td><td><strong>{r.grade}</strong></td></tr>)}</tbody>
          </table></div>
        </section>)}
      </>}
    </div>
  </section>;
}