import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Login from './pages/Login.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import api, { adminApi, advisorApi } from './services/api.js';

const seasons = ['Winter', 'Spring', 'Summer'];
const dateFields = [
  ['termStart', 'Term start'], ['termEnd', 'Term end'], ['teachingStart', 'Teaching start'],
  ['teachingEnd', 'Teaching end'], ['advisingDeadline', 'Advising deadline'],
  ['wholeScheduleSwapDeadline', 'Whole-schedule-swap deadline']
];

function AdminWorkspace() {
  const [tab, setTab] = useState('courses');
  const [courses, setCourses] = useState([]);
  const [terms, setTerms] = useState([]);
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [course, setCourse] = useState({ code: '', name: '', creditHours: '', category: 'core', faculty: 'MET', major: '', recommendedSemester: '', offeringSeasons: [], prerequisiteCodes: '' });
  const [term, setTerm] = useState({ name: '', academicYear: '', season: 'Winter', termStart: '', termEnd: '', teachingStart: '', teachingEnd: '', advisingDeadline: '', wholeScheduleSwapDeadline: '' });

  const loadData = useCallback(async () => {
    try {
      const [courseResult, termResult] = await Promise.all([adminApi.get('/courses'), adminApi.get('/terms')]);
      setCourses(courseResult.data.courses);
      setTerms(termResult.data.terms);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load administrator data.');
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const submit = async (event, endpoint, payload, success) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await adminApi.post(endpoint, payload);
      setMessage(success);
      await loadData();
      return true;
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to save changes.');
      return false;
    } finally { setBusy(false); }
  };

  const createCourse = async (event) => {
    const payload = { ...course, prerequisiteCodes: course.prerequisiteCodes.split(',').map((value) => value.trim()).filter(Boolean) };
    if (await submit(event, '/courses', payload, 'Course added to the catalogue.')) {
      setCourse({ code: '', name: '', creditHours: '', category: 'core', faculty: 'MET', major: '', recommendedSemester: '', offeringSeasons: [], prerequisiteCodes: '' });
    }
  };

  const startCourseEdit = () => setEditDraft({
    code: selectedCourse.code,
    name: selectedCourse.name,
    creditHours: String(selectedCourse.creditHours),
    category: selectedCourse.category,
    faculty: selectedCourse.faculty || 'MET',
    major: selectedCourse.major || 'MET',
    recommendedSemester: selectedCourse.recommendedSemester ? String(selectedCourse.recommendedSemester) : '',
    offeringSeasons: [...(selectedCourse.offeringSeasons || [])],
    prerequisiteCodes: (selectedCourse.prerequisiteCodes || []).join(', ')
  });

  const saveCourseEdit = async (event) => {
    event.preventDefault();
    if (!selectedCourse || !editDraft) return;
    setBusy(true);
    setMessage('');
    try {
      const payload = {
        ...editDraft,
        prerequisiteCodes: editDraft.prerequisiteCodes.split(',').map((value) => value.trim()).filter(Boolean)
      };
      const result = await adminApi.put(`/courses/${selectedCourse._id}`, payload);
      setSelectedCourse(result.data.course);
      setEditDraft(null);
      setMessage('Course updated successfully.');
      await loadData();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to update the course.');
    } finally { setBusy(false); }
  };

  const removeCourse = async () => {
    if (!selectedCourse || !window.confirm(`Delete ${selectedCourse.code} from the course catalogue?`)) return;
    setBusy(true);
    setMessage('');
    try {
      await adminApi.delete(`/courses/${selectedCourse._id}`);
      setSelectedCourse(null);
      setEditDraft(null);
      setMessage('Course deleted successfully.');
      await loadData();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to delete the course.');
    } finally { setBusy(false); }
  };

  const createTerm = async (event) => {
    if (await submit(event, '/terms', term, 'Academic term created.')) {
      setTerm({ name: '', academicYear: '', season: 'Winter', termStart: '', termEnd: '', teachingStart: '', teachingEnd: '', advisingDeadline: '', wholeScheduleSwapDeadline: '' });
    }
  };

  const field = (label, value, onChange, props = {}) => (
    <label className="admin-field" key={label}>{label}<input value={value} onChange={onChange} required {...props} /></label>
  );

  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">ADMINISTRATION</span><h2>Academic setup</h2><p>Manage the MET and DMET course catalogue and academic term dates.</p></div></div>
    <div className="admin-tabs" role="tablist">
      <button className={tab === 'courses' ? 'active' : ''} onClick={() => { setTab('courses'); setMessage(''); }}>Course catalogue</button>
      <button className={tab === 'terms' ? 'active' : ''} onClick={() => { setTab('terms'); setMessage(''); }}>Academic terms</button>
    </div>
    {message && <div className="admin-message" role="status">{message}</div>}

    {tab === 'courses' ? <div className="admin-columns">
      <form className="admin-card admin-form" onSubmit={createCourse}>
        <h3>Add a course</h3><p>Core, elective and humanities courses share this catalogue.</p>
        <div className="admin-form-grid">
          {field('Course code', course.code, (e) => setCourse({ ...course, code: e.target.value }), { placeholder: 'e.g. DMET 501' })}
          {field('Course name', course.name, (e) => setCourse({ ...course, name: e.target.value }))}
          {field('Credit hours', course.creditHours, (e) => setCourse({ ...course, creditHours: e.target.value }), { type: 'number', min: 0, step: '0.5' })}
          <label className="admin-field">Course type<select value={course.category} onChange={(e) => setCourse({ ...course, category: e.target.value })}><option value="core">Core</option><option value="elective">Elective</option><option value="huma">Huma</option></select></label>
          {field('Faculty', course.faculty, (e) => setCourse({ ...course, faculty: e.target.value }))}
          {field('Major', course.major, (e) => setCourse({ ...course, major: e.target.value }), { placeholder: 'CS, DMET, or MET' })}
          {field('Recommended semester', course.recommendedSemester, (e) => setCourse({ ...course, recommendedSemester: e.target.value }), { type: 'number', min: 1, max: 10 })}
          {field('Prerequisites (comma separated)', course.prerequisiteCodes, (e) => setCourse({ ...course, prerequisiteCodes: e.target.value }), { placeholder: 'CSEN 202, CSEN 301', required: false })}
        </div>
        <fieldset className="admin-season"><legend>Offering seasons</legend>{seasons.map((season) => <label key={season}><input type="checkbox" checked={course.offeringSeasons.includes(season)} onChange={(e) => setCourse({ ...course, offeringSeasons: e.target.checked ? [...course.offeringSeasons, season] : course.offeringSeasons.filter((item) => item !== season) })} />{season}</label>)}</fieldset>
        <button className="admin-primary" disabled={busy}>Add course</button>
      </form>
      <div className="admin-card">
        <div className="admin-card-title"><div><h3>Course catalogue</h3><p>{courses.length} courses</p></div></div>
        <div className="admin-course-list">{courses.map((item) => <button key={item._id} className={`admin-course-row ${selectedCourse?._id === item._id ? 'selected' : ''}`} onClick={() => { setSelectedCourse(item); setEditDraft(null); }}><span><strong>{item.code}</strong><small>{item.name}</small></span><span className="admin-tag">{item.category}</span></button>)}{!courses.length && <p className="admin-empty">No courses are in the catalogue yet.</p>}</div>
        {selectedCourse && <div className="admin-course-detail"><div className="admin-card-title"><div><span className="admin-eyebrow">COURSE DETAILS</span><h3>{selectedCourse.code}</h3></div><button className="admin-close" onClick={() => { setSelectedCourse(null); setEditDraft(null); }} aria-label="Close course details">×</button></div><p>{selectedCourse.name}</p><dl><div><dt>Credit hours</dt><dd>{selectedCourse.creditHours}</dd></div><div><dt>Type</dt><dd>{selectedCourse.category}</dd></div><div><dt>Faculty / major</dt><dd>{selectedCourse.faculty} / {selectedCourse.major}</dd></div><div><dt>Recommended semester</dt><dd>{selectedCourse.recommendedSemester || 'Not specified'}</dd></div><div><dt>Offering season</dt><dd>{selectedCourse.offeringSeasons?.join(', ') || 'Not specified'}</dd></div><div><dt>Prerequisites</dt><dd>{selectedCourse.prerequisiteCodes?.join(', ') || 'None'}</dd></div></dl>
          {!editDraft ? <div className="admin-course-actions"><button className="admin-primary" onClick={startCourseEdit}>Edit course</button><button className="admin-danger" disabled={busy} onClick={removeCourse}>Delete course</button></div> : <form className="admin-edit-form" onSubmit={saveCourseEdit}><h4>Edit course</h4><div className="admin-form-grid">
            {field('Course code', editDraft.code, (e) => setEditDraft({ ...editDraft, code: e.target.value }))}
            {field('Course name', editDraft.name, (e) => setEditDraft({ ...editDraft, name: e.target.value }))}
            {field('Credit hours', editDraft.creditHours, (e) => setEditDraft({ ...editDraft, creditHours: e.target.value }), { type: 'number', min: 0, step: '0.5' })}
            <label className="admin-field">Course type<select value={editDraft.category} onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value })}><option value="core">Core</option><option value="elective">Elective</option><option value="huma">Huma</option></select></label>
            {field('Faculty', editDraft.faculty, (e) => setEditDraft({ ...editDraft, faculty: e.target.value }))}
            {field('Major', editDraft.major, (e) => setEditDraft({ ...editDraft, major: e.target.value }))}
            {field('Recommended semester', editDraft.recommendedSemester, (e) => setEditDraft({ ...editDraft, recommendedSemester: e.target.value }), { type: 'number', min: 1, max: 10, required: false })}
            {field('Prerequisites (comma separated)', editDraft.prerequisiteCodes, (e) => setEditDraft({ ...editDraft, prerequisiteCodes: e.target.value }), { required: false })}
          </div><fieldset className="admin-season"><legend>Offering seasons</legend>{seasons.map((season) => <label key={season}><input type="checkbox" checked={editDraft.offeringSeasons.includes(season)} onChange={(e) => setEditDraft({ ...editDraft, offeringSeasons: e.target.checked ? [...editDraft.offeringSeasons, season] : editDraft.offeringSeasons.filter((item) => item !== season) })} />{season}</label>)}</fieldset><div className="admin-course-actions"><button className="admin-primary" disabled={busy}>Save course</button><button className="admin-secondary" type="button" onClick={() => setEditDraft(null)}>Cancel</button></div></form>}
        </div>}
      </div>
    </div> : <div className="admin-columns admin-term-columns">
      <form className="admin-card admin-form" onSubmit={createTerm}>
        <h3>Create an academic term</h3><p>Dates are checked for a valid term and teaching period.</p>
        <div className="admin-form-grid">
          {field('Term name', term.name, (e) => setTerm({ ...term, name: e.target.value }), { placeholder: 'Fall 2026' })}
          {field('Academic year', term.academicYear, (e) => setTerm({ ...term, academicYear: e.target.value }), { placeholder: '2026/2027' })}
          <label className="admin-field">Season<select value={term.season} onChange={(e) => setTerm({ ...term, season: e.target.value })}>{seasons.map((season) => <option key={season}>{season}</option>)}</select></label>
          {dateFields.map(([key, label]) => field(label, term[key], (e) => setTerm({ ...term, [key]: e.target.value }), { type: 'date' }))}
        </div>
        <button className="admin-primary" disabled={busy}>Create term</button>
      </form>
      <div className="admin-card"><h3>Academic terms</h3><p>{terms.length} terms</p><div className="admin-term-list">{terms.map((item) => <article key={item._id} className="admin-term-row"><div><strong>{item.name}</strong><span>{item.academicYear} · {item.season}</span></div><dl>{dateFields.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{new Date(item[key]).toLocaleDateString()}</dd></div>)}</dl></article>)}{!terms.length && <p>No academic terms have been created.</p>}</div></div>
    </div>}
  </section>;
}

const Dashboard = () => {
  const user = JSON.parse(localStorage.getItem('user'));
  const roleLabel = user?.role ? user.role.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase()) : 'User';
  const [showAdmin, setShowAdmin] = useState(user?.role === 'administrator');
  const [showAdvisor, setShowAdvisor] = useState(false);
  const handleLogout = async () => {
    try {
      await api.post('/logout');
      localStorage.removeItem('user');
      localStorage.removeItem('authToken');
      window.location.href = '/';
    } catch { alert('Logout failed'); }
  };
  if (!user) return <div style={{ textAlign: 'center', marginTop: '50px', color: 'white' }}>Please login first.</div>;
  return <div className="dashboard-layout"><div className="sidebar"><div className="sidebar-logo">GUC PORTAL</div><nav className="dashboard-nav"><button onClick={() => { setShowAdmin(false); setShowAdvisor(false); }}>Dashboard</button>{user.role === 'administrator' && <button onClick={() => { setShowAdmin(true); setShowAdvisor(false); }}>Academic setup</button>}{user.role === 'advisor' && <button onClick={() => { setShowAdmin(false); setShowAdvisor(true); }}>Advising students</button>}<div className="nav-muted">Schedules</div><div className="nav-muted">Settings</div></nav><div style={{ marginTop: 'auto' }}><button onClick={handleLogout} className="btn-logout">Sign Out</button></div></div><div className="main-content">{showAdmin && user.role === 'administrator' ? <AdminWorkspace /> : showAdvisor && user.role === 'advisor' ? <AdvisorWorkspace /> : <div className="glass-card"><h1 style={{ color: 'var(--text-bright)', marginBottom: '10px', fontSize: '32px' }}>Welcome back, {user.fullName || user.email.split('@')[0]}!</h1><p style={{ color: 'var(--text-muted)', fontSize: '16px', marginBottom: '30px' }}>Your academic schedule and advising records are now synchronized.</p><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}><div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '16px', border: '1px solid var(--glass-border)' }}><div style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase' }}>Role</div><div style={{ color: 'var(--success-glow)', fontSize: '18px', fontWeight: '700' }}>{roleLabel}</div></div><div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '16px', border: '1px solid var(--glass-border)' }}><div style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase' }}>Portal Version</div><div style={{ color: 'var(--text-bright)', fontSize: '18px', fontWeight: '700' }}>v1.0.0-Stable</div></div></div></div>}</div></div>;
};

function AdvisorWorkspace() {
  const [students, setStudents] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const loadStudents = useCallback(async () => {
    setBusy(true);
    try {
      const result = await advisorApi.get('/students');
      setStudents(result.data.students || []);
      setMessage('');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load advising students.');
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { loadStudents(); }, [loadStudents]);

  const openStudent = async (student) => {
    setBusy(true);
    setMessage('');
    try {
      const result = await advisorApi.get(`/students/${encodeURIComponent(student.id)}`);
      setSelectedStudent(result.data.student);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to open advising student details.');
    } finally { setBusy(false); }
  };

  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">ADVISING</span><h2>Advising students</h2><p>Select a student to open their advising details.</p></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    {selectedStudent ? <article className="admin-card advisor-student-detail">
      <div className="admin-card-title"><div><span className="admin-eyebrow">STUDENT DETAILS</span><h3>{selectedStudent.fullName}</h3></div><button className="admin-secondary" onClick={() => setSelectedStudent(null)}>Back to students</button></div>
      <dl><div><dt>Student ID</dt><dd>{selectedStudent.studentId || 'Not provided'}</dd></div><div><dt>GUC email</dt><dd>{selectedStudent.email}</dd></div><div><dt>Student type</dt><dd>{selectedStudent.studentType || 'Advising'}</dd></div><div><dt>Major</dt><dd>{selectedStudent.major || 'Not specified'}</dd></div><div><dt>Current semester</dt><dd>{selectedStudent.currentSemester || 'Not specified'}</dd></div><div><dt>Academic standing</dt><dd>{selectedStudent.academicStanding || 'Not specified'}</dd></div><div><dt>Assigned advisor</dt><dd>{selectedStudent.assignedAdvisor ? `${selectedStudent.assignedAdvisor.fullName} (${selectedStudent.assignedAdvisor.email})` : 'Unassigned'}</dd></div><div><dt>Schedule status</dt><dd>{selectedStudent.workflowStatus || 'Not started'}</dd></div><div><dt>Blocking step</dt><dd>{selectedStudent.blockingStep || 'None'}</dd></div><div><dt>Last updated</dt><dd>{selectedStudent.lastUpdateTime ? new Date(selectedStudent.lastUpdateTime).toLocaleString() : 'Not available'}</dd></div></dl>
    </article> : <div className="admin-card advisor-student-list"><div className="admin-card-title"><div><h3>Advising student list</h3><p>{students.length} students</p></div><button className="admin-secondary" disabled={busy} onClick={loadStudents}>Refresh</button></div>{students.map((student) => <button className="advisor-student-row" key={student.id} onClick={() => openStudent(student)} disabled={busy}><span><strong>{student.fullName}</strong><small>{student.studentId} · {student.major || 'Major not set'} · {student.assignedAdvisor?.fullName || 'Unassigned advisor'}</small></span><span className="admin-tag">{student.workflowStatus || 'Not started'}</span></button>)}{!students.length && !busy && <p className="admin-empty">No advising students are available.</p>}{busy && !students.length && <p className="admin-empty">Loading advising students…</p>}</div>}
  </section>;
}

function App() {
  return <Router><Routes><Route path="/" element={<Login />} /><Route path="/forgot-password" element={<ForgotPassword />} /><Route path="/reset-password" element={<ResetPassword />} /><Route path="/dashboard" element={<Dashboard />} /></Routes></Router>;
}

export default App;
