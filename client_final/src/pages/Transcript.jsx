import React, { useCallback, useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';
import GpaSummaryCard from '../components/GpaSummaryCard.jsx';
import { useStudentGpa } from '../hooks/useGpa.js';
import { formatGpa } from '../utils/gpa.js';

// Req 55 (view transcript by academic year) and Req 56 (download as PDF).
// Students view their own transcript; advisors/coordinators pick an advising student.
export default function Transcript({ user }) {
  const isStudent = ['normalStudent', 'advisingStudent'].includes(user.role);
  const [roster, setRoster] = useState([]);
  const [studentKey, setStudentKey] = useState(isStudent ? (user.id || user._id || user.studentId || '') : '');
  const [years, setYears] = useState([]);
  const [year, setYear] = useState('');
  const [transcript, setTranscript] = useState(null);
  const [selectedSeason, setSelectedSeason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const gpaReport = useStudentGpa(studentKey);
  const termGpa = (season) => gpaReport.data?.perTerm?.find((term) => term.academicYear === transcript?.academicYear && term.season === season)?.gpa;
  const handleSeasonTabKeyDown = (event) => {
    const tabs = [...event.currentTarget.parentElement.querySelectorAll('[role="tab"]')];
    const current = tabs.indexOf(event.currentTarget);
    const next = event.key === 'ArrowRight' ? (current + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (current - 1 + tabs.length) % tabs.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault(); tabs[next].focus(); tabs[next].click();
  };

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
      setSelectedSeason((current) => data.seasons.some((item) => item.season === current) ? current : data.seasons[0]?.season || '');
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
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      let text = 'Unable to download the transcript.';
      try { text = JSON.parse(await error.response.data.text()).message || text; } catch { /* keep default */ }
      setMessage(text);
    }
  };

  const activeSeason = transcript?.seasons.find((item) => item.season === selectedSeason);
  const totalCourses = transcript?.seasons.reduce((total, item) => total + item.results.length, 0) || 0;

  return <section className="admin-workspace transcript-page">
    <div className="admin-heading"><div><span className="admin-eyebrow">ACADEMIC RECORD</span><h2>Transcript</h2><p>{isStudent ? 'Review your academic results by year and term.' : 'Select an attended academic year to review course results.'}</p></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    {studentKey && <GpaSummaryCard gpa={gpaReport.data} loading={gpaReport.loading} error={gpaReport.error} isStudent={isStudent} />}
    <div className="admin-card transcript-card">
      <div className="schedule-viewer-controls transcript-controls">
        {!isStudent && <label className="admin-field">Student<select value={studentKey} onChange={(e) => setStudentKey(e.target.value)}>{roster.map((s) => <option key={s.id} value={s.id}>{s.fullName} · {s.studentId}</option>)}</select></label>}
        <label className="admin-field">Academic year<select value={year} onChange={(e) => { setYear(e.target.value); load(e.target.value); }} disabled={!years.length}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <button type="button" className="admin-primary" onClick={download} disabled={!transcript || busy}>Download PDF</button>
      </div>
      {busy && <p className="transcript-loading" role="status">Loading transcript…</p>}
      {transcript && <>
        <header className="transcript-summary"><div><h3>{transcript.student.fullName}</h3><p>{transcript.student.studentId} · {transcript.student.faculty} / {transcript.student.major}</p></div><div className="transcript-summary-stat"><strong>{totalCourses}</strong><span>course results</span></div></header>
        <div className="transcript-season-tabs" role="tablist" aria-label="Academic term results">
          {transcript.seasons.map(({ season, results }, index) => <button id={`transcript-season-tab-${index}`} key={season} type="button" role="tab" aria-controls="transcript-season-panel" aria-selected={selectedSeason === season} tabIndex={selectedSeason === season ? 0 : -1} onKeyDown={handleSeasonTabKeyDown} onClick={() => setSelectedSeason(season)}>{season}{termGpa(season) !== undefined && termGpa(season) !== null && <span className="gpa-term-chip">GPA {formatGpa(termGpa(season))}</span>}<span>{results.length}</span></button>)}
        </div>
        {activeSeason ? <section id="transcript-season-panel" className="transcript-season-panel" role="tabpanel" aria-labelledby={`transcript-season-tab-${transcript.seasons.findIndex((item) => item.season === selectedSeason)}`} tabIndex={0}>
          <div className="transcript-season-heading"><div><span className="admin-eyebrow">{transcript.academicYear}</span><h4>{activeSeason.season} results</h4></div><span>{termGpa(activeSeason.season) !== undefined && termGpa(activeSeason.season) !== null && <span className="gpa-term-pill">Term GPA {formatGpa(termGpa(activeSeason.season))}</span>} {activeSeason.results.length} course results</span></div>
          <div className="admin-table-wrap"><table className="admin-table transcript-results-table">
            <thead><tr><th>Code</th><th>Course</th><th>Hours</th><th>Result type</th><th>Grade</th></tr></thead>
            <tbody>{activeSeason.results.map((r, i) => <tr key={`${r.courseCode}-${r.attempt}-${i}`}><td><strong>{r.courseCode}</strong></td><td>{r.courseName}</td><td>{r.creditHours}</td><td>{r.attemptLabel}</td><td><strong>{r.grade}</strong></td></tr>)}</tbody>
          </table></div>
        </section> : <div className="transcript-empty-state"><strong>No results in this academic year</strong><span>Choose another year if one is available.</span></div>}
      </>}
      {!busy && !transcript && !message && <div className="transcript-empty-state"><strong>Select an academic year</strong><span>Transcript results will appear here.</span></div>}
    </div>
  </section>;
}