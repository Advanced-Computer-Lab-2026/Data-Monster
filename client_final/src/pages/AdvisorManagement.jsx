import React, { useEffect, useState, useCallback } from 'react';
import { coordinatorApi } from '../services/api.js';
import AcademicHistory from './AcademicHistory.jsx';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';

const errorText = (error, fallback) => error.response?.data?.message || fallback;
const emailNote = (status) => status === 'sent' ? 'A notification email was sent to the advisor.'
  : status === 'logged' ? 'No email was sent because SMTP delivery was not configured.'
  : 'The change was saved, but the notification email could not be sent.';

function AdvisorRoster({ onChanged }) {
  const { requestConfirmation } = useConfirmation();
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

  const change = async (request, target, throwOnError = false) => {
    setBusy(true); setMessage('');
    try {
      const { data } = await request();
      setMessage(`${data.message}. ${data.unassignedStudentCount ? `${data.unassignedStudentCount} student(s) now need a new advisor. ` : ''}${emailNote(data.emailStatus)}`);
      setPreview(null); setEmail('');
      await load(); onChanged?.();
    } catch (error) { setMessage(errorText(error, `Unable to update ${target}.`)); if (throwOnError) throw new Error(errorText(error, `Unable to update ${target}.`)); }
    finally { setBusy(false); }
  };

  const remove = (advisor) => {
    const count = advisor.assignedStudentCount;
    requestConfirmation({
      action: 'remove', itemName: `${advisor.fullName} from the advising system`,
      description: `Are you sure you want to remove ${advisor.fullName} from the advising system?${count ? ` ${count} assigned student(s) will be left without an advisor.` : ''} Their previous actions will be kept.`,
      successMessage: `${advisor.fullName} was removed from the advising system.`,
      onConfirm: () => change(() => coordinatorApi.delete(`/advisors/${encodeURIComponent(advisor.email)}`), advisor.fullName, true),
    });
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
  const [viewMode, setViewMode] = useState('advisor'); // 'advisor' or 'academic'

  const load = useCallback(async () => {
    try {
      const [studentResult, advisorResult] = await Promise.all([coordinatorApi.get('/advising-students'), coordinatorApi.get('/advisors')]);
      setStudents(studentResult.data.students);
      setAdvisors(advisorResult.data.advisors.filter((advisor) => advisor.inAdvisingSystem && advisor.accountStatus === 'Active'));
      setChoice({});
    } catch (error) { setMessage(errorText(error, 'Unable to load advising students.')); }
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  const loadHistory = async (student) => {
    setSelected(student);
    try { setHistory((await coordinatorApi.get(`/students/${student.studentId}/advisor-history`)).data.history); }
    catch (error) { setHistory([]); setMessage(errorText(error, 'Unable to load advisor history.')); }
  };

  const assign = async (student) => {
    const advisorEmail = choice[student.studentId] ?? student.assignedAdvisor?.email ?? '';
    if (!advisorEmail || advisorEmail === student.assignedAdvisor?.email) {
      setMessage(student.assignedAdvisor
        ? 'Choose a different advisor before reassigning this student.'
        : 'Choose an advisor before assigning this student.');
      return;
    }

    setBusy(true); setMessage('');
    try {
      const { data } = await coordinatorApi.put(`/students/${encodeURIComponent(student.studentId)}/advisor`, { advisorEmail });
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
      <div className="admin-course-list" style={{ maxHeight: 520 }}>{students.map((student) => {
        const currentAdvisorEmail = student.assignedAdvisor?.email || '';
        const selectedAdvisorEmail = choice[student.studentId] ?? currentAdvisorEmail;
        const canAssign = Boolean(selectedAdvisorEmail) && selectedAdvisorEmail !== currentAdvisorEmail;
        const currentAdvisorIsAvailable = advisors.some((advisor) => advisor.email === currentAdvisorEmail);
        return <div key={student.id} className={`admin-course-row ${selected?.studentId === student.studentId ? 'selected' : ''}`} style={{ cursor: 'default', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 180px' }}><strong>{student.studentId} · {student.fullName}</strong><small>{student.major} · Semester {student.currentSemester} · {student.assignedAdvisor ? `Advisor: ${student.assignedAdvisor.fullName}` : 'No advisor assigned'}</small></span>
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'flex-end' }}>
            <label className="admin-field" style={{ minWidth: 190 }}>
              <span>Assign advisor</span>
              <select
                aria-label={`Advisor for ${student.fullName}`}
                disabled={busy || !advisors.length}
                value={selectedAdvisorEmail}
                onChange={(event) => {
                  setChoice((current) => ({ ...current, [student.studentId]: event.target.value }));
                  setMessage('');
                }}
              >
                <option value="">Choose an advisor</option>
                {student.assignedAdvisor && !currentAdvisorIsAvailable && (
                  <option value={currentAdvisorEmail} disabled>{student.assignedAdvisor.fullName} (inactive or removed)</option>
                )}
                {advisors.map((advisor) => <option key={advisor.id} value={advisor.email}>{advisor.fullName} · {advisor.email}</option>)}
              </select>
            </label>
            <button className="admin-secondary" onClick={() => { setViewMode('advisor'); loadHistory(student); }}>
              Advisor History
            </button>
            <button className="admin-primary" onClick={() => { setViewMode('academic'); setSelected(student); }}>
              Academic History
            </button>
            <button className="admin-primary" disabled={busy || !canAssign} onClick={() => assign(student)}>
              {student.assignedAdvisor ? 'Reassign' : 'Assign'}
            </button>
          </span>
        </div>;
      })}{!students.length && <p>No advising students found.</p>}</div>
    </div>
  {viewMode === 'advisor' ? (
    <div className="admin-card">
      <h3>Advisor history</h3>
      {!selected ? <p>Select “History” on a student to see their previous advisors.</p> : <>
        <p>{selected.studentId} · {selected.fullName}</p>
        <div className="admin-slot-list">{history.map((entry) => (
          <article key={entry._id}>
            <strong style={{ textTransform: 'capitalize' }}>{entry.action}{entry.advisorName ? ` →
  ${entry.advisorName}` : ''}</strong>
            {entry.previousAdvisorName && <span>Previous advisor: {entry.previousAdvisorName}</span>}
            {entry.reason && <span>Reason: {entry.reason}</span>} 
            <span>{new Date(entry.createdAt).toLocaleString()}{entry.performedByName ? ` · by
  ${entry.performedByName}` : ''}</span>
          </article>
        ))}
        {!history.length && <p>No advisor changes recorded yet.</p>}
        </div>
      </>}
    </div>
  ) : (
    <div className="admin-card">
      {selected ? (
        <AcademicHistory 
          studentId={selected.studentId} 
          onBack={() => setViewMode('advisor')}
        />
      ) : (
        <p>Select “Academic History” on a student to view their transcript.</p>
      )}
    </div>
  )}

  </div>;
}

export default function AdvisorManagement() {
  const [tab, setTab] = useState('roster');
  const [refreshKey, setRefreshKey] = useState(0);
  const onTabKeyDown = (event) => {
    const tabs = [...event.currentTarget.parentElement.querySelectorAll('[role="tab"]')];
    const current = tabs.indexOf(event.currentTarget);
    const next = event.key === 'ArrowRight' ? (current + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (current - 1 + tabs.length) % tabs.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault(); tabs[next].focus(); tabs[next].click();
  };
  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">COORDINATION</span><h2>Advisors</h2><p>Manage who is in the advising system and who advises each advising student.</p></div></div>
    <div className="admin-tabs" role="tablist" aria-label="Advisor management sections">
      <button id="advisor-roster-tab" type="button" role="tab" aria-controls="advisor-management-panel" aria-selected={tab === 'roster'} tabIndex={tab === 'roster' ? 0 : -1} className={tab === 'roster' ? 'active' : ''} onKeyDown={onTabKeyDown} onClick={() => setTab('roster')}>Advisor roster</button>
      <button id="advisor-assign-tab" type="button" role="tab" aria-controls="advisor-management-panel" aria-selected={tab === 'assign'} tabIndex={tab === 'assign' ? 0 : -1} className={tab === 'assign' ? 'active' : ''} onKeyDown={onTabKeyDown} onClick={() => setTab('assign')}>Assign advisors</button>
    </div>
    <div id="advisor-management-panel" role="tabpanel" aria-labelledby={tab === 'roster' ? 'advisor-roster-tab' : 'advisor-assign-tab'} tabIndex={0}>{tab === 'roster' ? <AdvisorRoster onChanged={() => setRefreshKey((key) => key + 1)} /> : <AdvisorAssignment refreshKey={refreshKey} />}</div>
  </section>;
}
