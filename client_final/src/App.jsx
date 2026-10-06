import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Login from './pages/Login.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import api, { adminApi } from './services/api.js';
import CourseOfferings from './pages/CourseOfferings.jsx';
import CourseCsvImport from './pages/CourseCsvImport.jsx';
import './App.css';
import StudentDirectory from './pages/StudentDirectory.jsx';
import AdvisorManagement from './pages/AdvisorManagement.jsx';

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
      <button className={tab === 'offerings' ? 'active' : ''} onClick={() => { setTab('offerings'); setMessage(''); }}>Course offerings</button>
      <button className={tab === 'import' ? 'active' : ''} onClick={() => { setTab('import'); setMessage(''); }}>Import courses</button>
    </div>
    {message && <div className="admin-message" role="status">{message}</div>}

    {tab === 'offerings' ? <CourseOfferings /> : tab === 'import' ? <CourseCsvImport /> : tab === 'courses' ? <div className="admin-columns">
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
        <div className="admin-course-list">{courses.map((item) => <button key={item._id} className={`admin-course-row ${selectedCourse?._id === item._id ? 'selected' : ''}`} onClick={() => setSelectedCourse(item)}><span><strong>{item.code}</strong><small>{item.name}</small></span><span className="admin-tag">{item.category}</span></button>)}</div>
        {selectedCourse && <div className="admin-course-detail"><div className="admin-card-title"><div><span className="admin-eyebrow">COURSE DETAILS</span><h3>{selectedCourse.code}</h3></div><button className="admin-close" onClick={() => setSelectedCourse(null)} aria-label="Close course details">×</button></div><p>{selectedCourse.name}</p><dl><div><dt>Credit hours</dt><dd>{selectedCourse.creditHours}</dd></div><div><dt>Type</dt><dd>{selectedCourse.category}</dd></div><div><dt>Faculty / major</dt><dd>{selectedCourse.faculty} / {selectedCourse.major}</dd></div><div><dt>Recommended semester</dt><dd>{selectedCourse.recommendedSemester || 'Not specified'}</dd></div><div><dt>Offering season</dt><dd>{selectedCourse.offeringSeasons?.join(', ') || 'Not specified'}</dd></div><div><dt>Prerequisites</dt><dd>{selectedCourse.prerequisiteCodes?.join(', ') || 'None'}</dd></div></dl></div>}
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
  const roleLabel = user?.role
    ? user.role.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase())
    : 'User';

  const [page, setPage] = useState('overview');

  const roleLabel = user?.role ? user.role.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase()) : 'User';
  const [showAdmin, setShowAdmin] = useState(user?.role === 'administrator');
  const [showAdvisors, setShowAdvisors] = useState(user?.role === 'coordinator');
  const handleLogout = async () => {
    try {
      await api.post('/logout');
      localStorage.removeItem('user');
      localStorage.removeItem('authToken');
      window.location.href = '/';
    } catch {
      alert('Logout failed');
    }
  };

  if (!user) {
    return (
      <div style={{ textAlign: 'center', marginTop: '50px', color: 'white' }}>
        Please login first.
      </div>
    );
  }

  const canManageStudents = ['coordinator', 'administrator'].includes(
    user.role
  );

  const navButton = (key, label) => (
    <button
      type="button"
      className={page === key ? 'active' : ''}
      onClick={() => setPage(key)}
    >
      {label}
    </button>
  );

  let workspace;

  if (page === 'academic-setup' && user.role === 'administrator') {
    workspace = <AdminWorkspace />;
  } else if (page === 'students' && canManageStudents) {
    workspace = <StudentDirectory />;
  } else if (page === 'advisors' && user.role === 'coordinator') {
    workspace = <AdvisorManagement />;
  } else {
    workspace = (
      <div className="glass-card dashboard-overview">
        <span className="admin-eyebrow">GUC STUDENT PORTAL</span>
        <h1>
          Welcome back, {user.fullName || user.email.split('@')[0]}.
        </h1>
        <p>Your available tools are organized in the navigation.</p>

        <div className="overview-cards">
          <div>
            <span>Role</span>
            <strong>{roleLabel}</strong>
          </div>
          <div>
            <span>Portal version</span>
            <strong>v1.0.0-Stable</strong>
          </div>
        </div>

        {canManageStudents && (
          <p className="overview-hint">
            Open Student directory to search for a student and inspect their
            profile.
          </p>
        )}

        {user.role === 'coordinator' && (
          <p className="overview-hint">
            Advisor management verifies an advisor account before adding it
            to the advising system.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="dashboard-layout">
      <div className="sidebar">
        <div className="sidebar-logo">GUC PORTAL</div>

        <nav className="dashboard-nav" aria-label="Main navigation">
          {navButton('overview', 'Dashboard')}

          {user.role === 'administrator' &&
            navButton('academic-setup', 'Academic setup')}

          {canManageStudents &&
            navButton('students', 'Student directory')}

          {user.role === 'coordinator' &&
            navButton('advisors', 'Advisor management')}
        </nav>

        <div className="sidebar-account">
          <span>{user.fullName || user.email}</span>
          <button onClick={handleLogout} className="btn-logout">
            Sign out
          </button>
        </div>
      </div>

      <main className="main-content">{workspace}</main>
    </div>
  );
  if (!user) return <div style={{ textAlign: 'center', marginTop: '50px', color: 'white' }}>Please login first.</div>;
  return <div className="dashboard-layout"><div className="sidebar"><div className="sidebar-logo">GUC PORTAL</div><nav className="dashboard-nav"><button onClick={() => { setShowAdmin(false); setShowAdvisors(false); }}>Dashboard</button>{user.role === 'administrator' && <button onClick={() => setShowAdmin(true)}>Academic setup</button>}{user.role === 'coordinator' && <button onClick={() => setShowAdvisors(true)}>Advisors</button>}<div className="nav-muted">Schedules</div><div className="nav-muted">Settings</div></nav><div style={{ marginTop: 'auto' }}><button onClick={handleLogout} className="btn-logout">Sign Out</button></div></div><div className="main-content">{showAdmin && user.role === 'administrator' ? <AdminWorkspace /> : showAdvisors && user.role === 'coordinator' ? <AdvisorManagement /> : <div className="glass-card"><h1 style={{ color: 'var(--text-bright)', marginBottom: '10px', fontSize: '32px' }}>Welcome back, {user.fullName || user.email.split('@')[0]}!</h1><p style={{ color: 'var(--text-muted)', fontSize: '16px', marginBottom: '30px' }}>Your academic schedule and advising records are now synchronized.</p><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}><div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '16px', border: '1px solid var(--glass-border)' }}><div style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase' }}>Role</div><div style={{ color: 'var(--success-glow)', fontSize: '18px', fontWeight: '700' }}>{roleLabel}</div></div><div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '16px', border: '1px solid var(--glass-border)' }}><div style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase' }}>Portal Version</div><div style={{ color: 'var(--text-bright)', fontSize: '18px', fontWeight: '700' }}>v1.0.0-Stable</div></div></div></div>}</div></div>;
};

function App() {
  return <Router><Routes><Route path="/" element={<Login />} /><Route path="/forgot-password" element={<ForgotPassword />} /><Route path="/reset-password" element={<ResetPassword />} /><Route path="/dashboard" element={<Dashboard />} /></Routes></Router>;
}

export default App;
