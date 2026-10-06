import React, { useEffect, useState } from 'react';
import { coordinatorApi } from '../services/api.js';

const emailPattern = /^[^\s@]+@guc\.edu\.eg$/i;

export default function AdvisorManagement() {
  const [email, setEmail] = useState('');
  const [advisor, setAdvisor] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [message, setMessage] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!emailPattern.test(normalizedEmail)) {
      return undefined;
    }

    let cancelled = false;

    const timer = setTimeout(async () => {
      setLookingUp(true);

      try {
        const response = await coordinatorApi.get(
          '/advisors/lookup',
          { params: { email: normalizedEmail } }
        );

        if (!cancelled) {
          setAdvisor(response.data.advisor);
        }
      } catch (error) {
        if (!cancelled) {
          setLookupError(
            error.response?.data?.message ||
              'Unable to verify this advisor email.'
          );
        }
      } finally {
        if (!cancelled) {
          setLookingUp(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email]);

  const addAdvisor = async (event) => {
    event.preventDefault();

    if (!advisor || advisor.isInAdvisingSystem) {
      return;
    }

    setAdding(true);
    setMessage('');

    try {
      const response = await coordinatorApi.post('/advisors', {
        email: advisor.email
      });

      setAdvisor(response.data.advisor);
      setMessage(
        `${response.data.advisor.fullName} was added to the advising system.`
      );
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to add this advisor.'
      );
    } finally {
      setAdding(false);
    }
  };

  return (
    <section className="advisor-workspace">
      <header className="directory-heading">
        <div>
          <span className="admin-eyebrow">COORDINATOR TOOLS</span>
          <h2>Advisor management</h2>
          <p>
            Verify an existing advisor account with their GUC email, then add
            them to the advising system.
          </p>
        </div>
      </header>

      <form className="admin-card advisor-form" onSubmit={addAdvisor}>
        <label className="admin-field">
          Advisor GUC email
          <input
            type="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setAdvisor(null);
              setLookupError('');
              setMessage('');
            }}
            placeholder="name@guc.edu.eg"
            autoComplete="email"
          />
        </label>

        <p className="advisor-hint">
          Only an active advisor account ending in{' '}
          <strong>@guc.edu.eg</strong> can be added.
        </p>

        {lookingUp && (
          <p className="advisor-status" role="status">
            Checking advisor account…
          </p>
        )}

        {lookupError && (
          <p className="advisor-error" role="status">
            {lookupError}
          </p>
        )}

        {advisor && (
          <div className="advisor-match" role="status">
            <span className="advisor-avatar">
              {advisor.fullName
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0])
                .join('')
                .toUpperCase()}
            </span>

            <div>
              <strong>{advisor.fullName}</strong>
              <span>{advisor.email}</span>
            </div>

            <span
              className={`admin-tag ${
                advisor.isInAdvisingSystem ? 'published' : ''
              }`}
            >
              {advisor.isInAdvisingSystem
                ? 'Already added'
                : 'Verified advisor'}
            </span>
          </div>
        )}

        {message && (
          <div className="admin-message" role="status">
            {message}
          </div>
        )}

        <button
          className="admin-primary"
          type="submit"
          disabled={!advisor || advisor.isInAdvisingSystem || adding}
        >
          {adding
            ? 'Adding advisor…'
            : advisor?.isInAdvisingSystem
              ? 'Advisor already added'
              : 'Add advisor'}
        </button>
      </form>
    </section>
  );
}
import React, { useCallback, useEffect, useState } from 'react';
import { coordinatorApi } from '../services/api.js';

const errorText = (error, fallback) => error.response?.data?.message || fallback;
const emailNote = (status) => status === 'sent' ? 'A notification email was sent to the advisor.'
  : status === 'logged' ? 'Email delivery is not configured, so the notification was printed in the server terminal.'
  : 'The change was saved, but the notification email could not be sent.';

function AdvisorRoster({ onChanged }) {
  const [advisors, setAdvisors] = useState([]);
  const [email, setEmail] = useState('');
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setAdvisors((await coordinatorApi.get('/advisors')).data.advisors); }
    catch (error) { setMessage(errorText(error, 'Unable to load advisors.')); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const lookup = async (event) => {
    event?.preventDefault();
    setMessage(''); setPreview(null);
    try { setPreview((await coordinatorApi.get('/advisors/lookup', { params: { email } })).data.advisor); }
    catch (error) { setMessage(errorText(error, 'Unable to look up this advisor.')); }
  };

  const change = async (request, target) => {
    setBusy(true); setMessage('');
    try {
      const { data } = await request();
      setMessage(`${data.message}. ${data.unassignedStudentCount ? `${data.unassignedStudentCount} student(s) now need a new advisor. ` : ''}${emailNote(data.emailStatus)}`);
      setPreview(null); setEmail('');
      await load(); onChanged?.();
    } catch (error) { setMessage(errorText(error, `Unable to update ${target}.`)); }
    finally { setBusy(false); }
  };

  const remove = (advisor) => {
    const count = advisor.assignedStudentCount;
    if (!window.confirm(`Remove ${advisor.fullName} from the advising system?${count ? ` ${count} assigned student(s) will be left without an advisor.` : ''} Their previous actions are kept.`)) return;
    change(() => coordinatorApi.delete(`/advisors/${encodeURIComponent(advisor.email)}`), advisor.fullName);
  };

  return <div className="admin-columns">
    <div className="admin-card admin-form">
      <h3>Add or remove an advisor</h3><p>Enter the advisor's GUC email to confirm who they are before making a change.</p>
      <form onSubmit={lookup}>
        <label className="admin-field">Advisor GUC email<input type="email" required value={email} onChange={(e) => { setEmail(e.target.value); setPreview(null); }} placeholder="name@guc.edu.eg" /></label>
        <button className="admin-secondary" style={{ marginTop: 12 }}>Find advisor</button>
      </form>
      {message && <div className="admin-message" role="status" style={{ marginTop: 16 }}>{message}</div>}
      {preview && <div className="admin-course-detail">
        <span className="admin-eyebrow">ADVISOR FOUND</span><h3>{preview.fullName}</h3>
        <p>{preview.email} · {preview.inAdvisingSystem ? `In the advising system · ${preview.assignedStudentCount} assigned student(s)` : 'Not in the advising system'}</p>
        {preview.inAdvisingSystem
          ? <button className="admin-secondary" disabled={busy} onClick={() => remove(preview)}>Remove from advising system</button>
          : <button className="admin-primary" disabled={busy} onClick={() => change(() => coordinatorApi.post('/advisors', { email: preview.email }), preview.fullName)}>Add to advising system</button>}
      </div>}
    </div>
    <div className="admin-card">
      <div className="admin-card-title"><div><h3>Advisors</h3><p>{advisors.length} advisor accounts</p></div></div>
      <div className="admin-course-list">{advisors.map((advisor) => <div key={advisor.id} className="admin-course-row" style={{ cursor: 'default' }}>
        <span><strong>{advisor.fullName}</strong><small>{advisor.email} · {advisor.assignedStudentCount} student(s)</small></span>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className={`admin-tag ${advisor.inAdvisingSystem ? 'published' : ''}`}>{advisor.inAdvisingSystem ? 'In system' : 'Removed'}</span>
          {advisor.inAdvisingSystem && <button className="admin-remove" style={{ position: 'static' }} disabled={busy} onClick={() => remove(advisor)}>Remove</button>}
        </span>
      </div>)}</div>
    </div>
  </div>;
}

function AdvisorAssignment({ refreshKey }) {
  const [students, setStudents] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [choice, setChoice] = useState({});
  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [studentResult, advisorResult] = await Promise.all([coordinatorApi.get('/advising-students'), coordinatorApi.get('/advisors')]);
      setStudents(studentResult.data.students);
      setAdvisors(advisorResult.data.advisors.filter((advisor) => advisor.inAdvisingSystem && advisor.accountStatus === 'Active'));
    } catch (error) { setMessage(errorText(error, 'Unable to load advising students.')); }
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  const loadHistory = async (student) => {
    setSelected(student);
    try { setHistory((await coordinatorApi.get(`/students/${student.studentId}/advisor-history`)).data.history); }
    catch (error) { setHistory([]); setMessage(errorText(error, 'Unable to load advisor history.')); }
  };

  const assign = async (student) => {
    setBusy(true); setMessage('');
    try {
      const { data } = await coordinatorApi.put(`/students/${student.studentId}/advisor`, { advisorEmail: choice[student.studentId] });
      setMessage(data.message);
      await load();
      if (selected?.studentId === student.studentId) await loadHistory(student);
    } catch (error) { setMessage(errorText(error, 'Unable to assign the advisor.')); }
    finally { setBusy(false); }
  };

  return <div className="admin-columns">
    <div className="admin-card">
      <div className="admin-card-title"><div><h3>Advising students</h3><p>Choose an advisor and assign or reassign. Schedules, requests and plans are kept.</p></div></div>
      {message && <div className="admin-message" role="status">{message}</div>}
      <div className="admin-course-list" style={{ maxHeight: 520 }}>{students.map((student) => <div key={student.id} className={`admin-course-row ${selected?.studentId === student.studentId ? 'selected' : ''}`} style={{ cursor: 'default', gap: 12 }}>
        <span><strong>{student.studentId} · {student.fullName}</strong><small>{student.major} · Semester {student.currentSemester} · {student.assignedAdvisor ? `Advisor: ${student.assignedAdvisor.fullName}` : 'No advisor assigned'}</small></span>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select className="admin-secondary" aria-label={`Advisor for ${student.fullName}`} value={choice[student.studentId] || ''} onChange={(e) => setChoice({ ...choice, [student.studentId]: e.target.value })}>
            <option value="">Select advisor</option>
            {advisors.filter((advisor) => advisor.email !== student.assignedAdvisor?.email).map((advisor) => <option key={advisor.id} value={advisor.email}>{advisor.fullName}</option>)}
          </select>
          <button className="admin-primary" disabled={busy || !choice[student.studentId]} onClick={() => assign(student)}>{student.assignedAdvisor ? 'Reassign' : 'Assign'}</button>
          <button className="admin-secondary" onClick={() => loadHistory(student)}>History</button>
        </span>
      </div>)}{!students.length && <p>No advising students found.</p>}</div>
    </div>
    <div className="admin-card">
      <h3>Advisor history</h3>
      {!selected ? <p>Select “History” on a student to see their previous advisors.</p> : <>
        <p>{selected.studentId} · {selected.fullName}</p>
        <div className="admin-slot-list">{history.map((entry) => <article key={entry._id}>
          <strong style={{ textTransform: 'capitalize' }}>{entry.action}{entry.advisorName ? ` → ${entry.advisorName}` : ''}</strong>
          {entry.previousAdvisorName && <span>Previous advisor: {entry.previousAdvisorName}</span>}
          {entry.reason && <span>Reason: {entry.reason}</span>}
          <span>{new Date(entry.createdAt).toLocaleString()}{entry.performedByName ? ` · by ${entry.performedByName}` : ''}</span>
        </article>)}{!history.length && <p>No advisor changes recorded yet.</p>}</div>
      </>}
    </div>
  </div>;
}

export default function AdvisorManagement() {
  const [tab, setTab] = useState('roster');
  const [refreshKey, setRefreshKey] = useState(0);
  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">COORDINATION</span><h2>Advisors</h2><p>Manage who is in the advising system and who advises each advising student.</p></div></div>
    <div className="admin-tabs" role="tablist">
      <button className={tab === 'roster' ? 'active' : ''} onClick={() => setTab('roster')}>Advisor roster</button>
      <button className={tab === 'assign' ? 'active' : ''} onClick={() => setTab('assign')}>Assign advisors</button>
    </div>
    {tab === 'roster' ? <AdvisorRoster onChanged={() => setRefreshKey((key) => key + 1)} /> : <AdvisorAssignment refreshKey={refreshKey} />}
  </section>;
}
