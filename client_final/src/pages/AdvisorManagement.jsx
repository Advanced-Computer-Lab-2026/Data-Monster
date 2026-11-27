import React, { useEffect, useState, useCallback } from 'react';
import { coordinatorApi } from '../services/api.js';
import AcademicHistory from './AcademicHistory.jsx';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';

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
  const [manageOpen, setManageOpen] = useState(false);
  const managePanelRef = useDialogFocus(manageOpen, () => setManageOpen(false));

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

  return <div className="advisor-roster-page">
    <div className="admin-card advisor-roster-card">
      <div className="advisor-roster-heading"><div><h3>Advisors</h3><p>{advisors.length} advisor accounts</p></div><button type="button" className="admin-primary" onClick={() => setManageOpen(true)}>Add or remove an advisor</button></div>
      {message && !manageOpen && <div className="admin-message" role="status">{message}</div>}
      <div className="admin-table-wrap advisor-roster-table-wrap"><table className="admin-table advisor-roster-table">
        <thead><tr><th scope="col">Advisor</th><th scope="col">Assigned students</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
        <tbody>{advisors.map((advisor) => <tr key={advisor.id}>
          <td><span className="advisor-roster-person"><strong>{advisor.fullName}</strong><small>{advisor.email}</small></span></td>
          <td>{advisor.assignedStudentCount}</td>
          <td><span className={`admin-tag ${advisor.inAdvisingSystem ? 'published' : ''}`}>{advisor.inAdvisingSystem ? 'In system' : 'Removed'}</span></td>
          <td>{advisor.inAdvisingSystem ? <button type="button" className="admin-remove advisor-roster-remove" disabled={busy} aria-label={`Remove ${advisor.fullName} from the advising system`} onClick={() => remove(advisor)}>Remove</button> : <span aria-hidden="true">—</span>}</td>
        </tr>)}{!advisors.length && <tr><td colSpan="4">No advisor accounts found.</td></tr>}</tbody>
      </table></div>
    </div>
    {manageOpen && <div className="filter-menu-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setManageOpen(false); }}>
      <aside ref={managePanelRef} className="filter-menu-panel" role="dialog" aria-modal="true" aria-labelledby="advisor-roster-manage-title" tabIndex={-1}>
        <header className="filter-menu-header"><div><span className="admin-eyebrow">COORDINATION</span><h2 id="advisor-roster-manage-title">Add or remove an advisor</h2></div><button type="button" className="filter-menu-close" aria-label="Close advisor management panel" onClick={() => setManageOpen(false)}>×</button></header>
        <div className="filter-menu-content advisor-roster-panel-content">
          <p>Enter the advisor's GUC email to confirm who they are before making a change.</p>
          <form onSubmit={lookup}>
            <label className="admin-field">Advisor GUC email<input type="email" required value={email} onChange={(event) => { setEmail(event.target.value); setPreview(null); }} placeholder="name@guc.edu.eg" /></label>
            <button className="admin-secondary" disabled={busy}>Find advisor</button>
          </form>
          {message && <div className="admin-message" role="status">{message}</div>}
          {preview && <div className="admin-course-detail advisor-roster-preview">
            <span className="admin-eyebrow">ADVISOR FOUND</span><h3>{preview.fullName}</h3>
            <p>{preview.email} · {preview.inAdvisingSystem ? `In the advising system · ${preview.assignedStudentCount} assigned student(s)` : 'Not in the advising system'}</p>
            {preview.inAdvisingSystem
              ? <button type="button" className="admin-secondary" disabled={busy} onClick={() => remove(preview)}>Remove from advising system</button>
              : <button type="button" className="admin-primary" disabled={busy} onClick={() => change(() => coordinatorApi.post('/advisors', { email: preview.email }), preview.fullName)}>Add to advising system</button>}
          </div>}
        </div>
        <footer className="filter-menu-footer"><button type="button" className="admin-secondary" onClick={() => setManageOpen(false)}>Close</button></footer>
      </aside>
    </div>}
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
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyPanelRef = useDialogFocus(historyOpen, () => setHistoryOpen(false));
  const [academicHistoryOpen, setAcademicHistoryOpen] = useState(false);
  const academicHistoryPanelRef = useDialogFocus(academicHistoryOpen, () => setAcademicHistoryOpen(false));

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
    setHistoryOpen(true);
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

  return <div className="advisor-assignment-page">
    <div className="admin-card advisor-assignment-card">
      <div className="admin-card-title"><div><h3>Advising students</h3><p>Choose an advisor and assign or reassign. Schedules, requests and plans are kept.</p></div></div>
      {message && <div className="admin-message" role="status">{message}</div>}
      <div className="admin-course-list advisor-assignment-list" style={{ maxHeight: 520 }}>{students.map((student) => {
        const currentAdvisorEmail = student.assignedAdvisor?.email || '';
        const selectedAdvisorEmail = choice[student.studentId] ?? currentAdvisorEmail;
        const canAssign = Boolean(selectedAdvisorEmail) && selectedAdvisorEmail !== currentAdvisorEmail;
        const currentAdvisorIsAvailable = advisors.some((advisor) => advisor.email === currentAdvisorEmail);
        return <div key={student.id} className={`admin-course-row advisor-assignment-row ${selected?.studentId === student.studentId ? 'selected' : ''}`}>
          <span className="advisor-assignment-student"><strong>{student.studentId} · {student.fullName}</strong><small>{student.major} · Semester {student.currentSemester} · {student.assignedAdvisor ? `Advisor: ${student.assignedAdvisor.fullName}` : 'No advisor assigned'}</small></span>
          <label className="admin-field advisor-assignment-select">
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
          <span className="advisor-assignment-actions">
            <button type="button" className="admin-secondary" onClick={() => loadHistory(student)}>
              Advisor History
            </button>
            <button type="button" className="admin-primary" onClick={() => { setSelected(student); setAcademicHistoryOpen(true); }}>
              Academic History
            </button>
            <button type="button" className="admin-primary" disabled={busy || !canAssign} onClick={() => assign(student)}>
              {student.assignedAdvisor ? 'Reassign' : 'Assign'}
            </button>
          </span>
        </div>;
      })}{!students.length && <p>No advising students found.</p>}</div>
    </div>
  {historyOpen && <div className="filter-menu-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setHistoryOpen(false); }}>
    <aside ref={historyPanelRef} className="filter-menu-panel" role="dialog" aria-modal="true" aria-labelledby="advisor-history-panel-title" tabIndex={-1}>
      <header className="filter-menu-header"><div><span className="admin-eyebrow">COORDINATION</span><h2 id="advisor-history-panel-title">Advisor history</h2></div><button type="button" className="filter-menu-close" aria-label="Close advisor history" onClick={() => setHistoryOpen(false)}>×</button></header>
      <div className="filter-menu-content advisor-history-panel-content">
        {selected && <><p><strong>{selected.studentId}</strong> · {selected.fullName}</p>
          <div className="admin-slot-list">{history.map((entry) => <article key={entry._id}>
            <strong style={{ textTransform: 'capitalize' }}>{entry.action}{entry.advisorName ? ` → ${entry.advisorName}` : ''}</strong>
            {entry.previousAdvisorName && <span>Previous advisor: {entry.previousAdvisorName}</span>}
            {entry.reason && <span>Reason: {entry.reason}</span>}
            <span>{new Date(entry.createdAt).toLocaleString()}{entry.performedByName ? ` · by ${entry.performedByName}` : ''}</span>
          </article>)}
          {!history.length && <p>No advisor changes recorded yet.</p>}</div>
        </>}
      </div>
      <footer className="filter-menu-footer"><button type="button" className="admin-secondary" onClick={() => setHistoryOpen(false)}>Close</button></footer>
    </aside>
  </div>}

  {academicHistoryOpen && selected && <div className="filter-menu-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAcademicHistoryOpen(false); }}>
    <aside ref={academicHistoryPanelRef} className="filter-menu-panel advisor-academic-history-panel" role="dialog" aria-modal="true" aria-labelledby="advisor-academic-history-title" tabIndex={-1}>
      <header className="filter-menu-header"><div><span className="admin-eyebrow">COORDINATION</span><h2 id="advisor-academic-history-title">Academic history</h2><p>{selected.studentId} · {selected.fullName}</p></div><button type="button" className="filter-menu-close" aria-label="Close academic history" onClick={() => setAcademicHistoryOpen(false)}>×</button></header>
      <div className="filter-menu-content advisor-academic-history-content">
        <AcademicHistory studentId={selected.id} onBack={() => setAcademicHistoryOpen(false)} />
      </div>
    </aside>
  </div>}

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
