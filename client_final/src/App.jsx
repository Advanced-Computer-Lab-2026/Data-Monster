import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Login from './pages/Login.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import api, { adminApi } from './services/api.js';
import AcademicTerms from './pages/AcademicTerms.jsx';
import CourseOfferings from './pages/CourseOfferings.jsx';
import CourseCsvImport from './pages/CourseCsvImport.jsx';
import './App.css';
import StudentDirectory from './pages/StudentDirectory.jsx';
import AdvisorManagement from './pages/AdvisorManagement.jsx';
import { ProfilePage, NotificationsPage, WalletPage } from './pages/SelfService.jsx';
import Schedules from './pages/Schedules.jsx';
import RegisteredCourses from './pages/RegisteredCourses.jsx';
import SlotChange from './pages/SlotChange.jsx';
import Transcript from './pages/Transcript.jsx';
import SchedulingPreferences from './pages/SchedulingPreferences.jsx';
import AdvisorStudents from './pages/AdvisorStudents.jsx';
import CoordinatorWorkflows from './pages/CoordinatorWorkflows.jsx';
import ScheduleHistory from './pages/ScheduleHistory.jsx';
import StudentRequests from './pages/StudentRequests.jsx';
import AdvisorSlotChanges from './pages/AdvisorSlotChanges.jsx';
import ExtraHoursFinancialRecords from './pages/ExtraHoursFinancialRecords.jsx';
import StudentGraduationPlan from './pages/StudentGraduationPlan.jsx';
import ScheduleSwap from './pages/ScheduleSwap.jsx';
import SchedulingMyRequests from './pages/SchedulingMyRequests.jsx';
import { getScheduleNavigationItems } from './utils/scheduleNavigation.js';
import ConfirmationProvider, { useConfirmation } from './components/ConfirmationProvider.jsx';

const seasons = ['Winter', 'Spring', 'Summer'];
const dateFields = [
  ['termStart', 'Term start'], ['termEnd', 'Term end'], ['teachingStart', 'Teaching start'],
  ['teachingEnd', 'Teaching end'], ['advisingDeadline', 'Advising deadline'],
  ['wholeScheduleSwapDeadline', 'Whole-schedule-swap deadline']
];

function AdminWorkspace() {
  const { requestConfirmation } = useConfirmation();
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

  const startCourseEdit = () => setEditDraft({ code: selectedCourse.code, name: selectedCourse.name, creditHours: String(selectedCourse.creditHours), category: selectedCourse.category, faculty: selectedCourse.faculty || 'MET', major: selectedCourse.major || 'MET', recommendedSemester: selectedCourse.recommendedSemester ? String(selectedCourse.recommendedSemester) : '', offeringSeasons: [...(selectedCourse.offeringSeasons || [])], prerequisiteCodes: (selectedCourse.prerequisiteCodes || []).join(', ') });

  const saveCourseEdit = async (event) => {
    event.preventDefault();
    if (!selectedCourse || !editDraft) return;
    setBusy(true); setMessage('');
    try {
      const payload = { ...editDraft, prerequisiteCodes: editDraft.prerequisiteCodes.split(',').map((value) => value.trim()).filter(Boolean) };
      const result = await adminApi.put(`/courses/${selectedCourse._id}`, payload);
      setSelectedCourse(result.data.course); setEditDraft(null); setMessage('Course updated successfully.'); await loadData();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to update the course.'); }
    finally { setBusy(false); }
  };

  const removeCourse = () => {
    if (!selectedCourse) return;
    const course = selectedCourse;
    requestConfirmation({ action: 'delete', itemName: `${course.code} · ${course.name}`, successMessage: `Course ${course.code} deleted successfully.`, onConfirm: async () => {
      setBusy(true); setMessage('');
      try { await adminApi.delete(`/courses/${course._id}`); setSelectedCourse(null); setEditDraft(null); setMessage('Course deleted successfully.'); await loadData(); }
      catch (error) { const text = error.response?.data?.message || 'Unable to delete the course.'; setMessage(text); throw new Error(text); }
      finally { setBusy(false); }
    } });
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

    {tab === 'offerings' ? <CourseOfferings /> : tab === 'import' ? <CourseCsvImport /> : tab === 'terms' ? <AcademicTerms /> : tab === 'courses' ? <div className="admin-columns">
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
          {!editDraft ? <div className="admin-course-actions"><button className="admin-primary" onClick={startCourseEdit}>Edit course</button><button className="admin-danger" disabled={busy} onClick={removeCourse}>Delete course</button></div> : <form className="admin-edit-form" onSubmit={saveCourseEdit}><h4>Edit course</h4><div className="admin-form-grid">{field('Course code', editDraft.code, (e) => setEditDraft({ ...editDraft, code: e.target.value }))}{field('Course name', editDraft.name, (e) => setEditDraft({ ...editDraft, name: e.target.value }))}{field('Credit hours', editDraft.creditHours, (e) => setEditDraft({ ...editDraft, creditHours: e.target.value }), { type: 'number', min: 0, step: '0.5' })}<label className="admin-field">Course type<select value={editDraft.category} onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value })}><option value="core">Core</option><option value="elective">Elective</option><option value="huma">Huma</option></select></label>{field('Faculty', editDraft.faculty, (e) => setEditDraft({ ...editDraft, faculty: e.target.value }))}{field('Major', editDraft.major, (e) => setEditDraft({ ...editDraft, major: e.target.value }))}{field('Recommended semester', editDraft.recommendedSemester, (e) => setEditDraft({ ...editDraft, recommendedSemester: e.target.value }), { type: 'number', min: 1, max: 10, required: false })}{field('Prerequisites (comma separated)', editDraft.prerequisiteCodes, (e) => setEditDraft({ ...editDraft, prerequisiteCodes: e.target.value }), { required: false })}</div><fieldset className="admin-season"><legend>Offering seasons</legend>{seasons.map((season) => <label key={season}><input type="checkbox" checked={editDraft.offeringSeasons.includes(season)} onChange={(e) => setEditDraft({ ...editDraft, offeringSeasons: e.target.checked ? [...editDraft.offeringSeasons, season] : editDraft.offeringSeasons.filter((item) => item !== season) })} />{season}</label>)}</fieldset><div className="admin-course-actions"><button className="admin-primary" disabled={busy}>Save course</button><button className="admin-secondary" type="button" onClick={() => setEditDraft(null)}>Cancel</button></div></form>}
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
  const { notify } = useConfirmation();
  const user = JSON.parse(localStorage.getItem('user'));
  const roleLabel = user?.role
    ? user.role.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase())
    : 'User';

  const [page, setPage] = useState('overview');
  const [scheduleExpanded, setScheduleExpanded] = useState(false);

  const handleLogout = async () => {
    try {
      await api.post('/logout');
      localStorage.removeItem('user');
      localStorage.removeItem('authToken');
      window.location.href = '/';
    } catch {
      notify('Logout failed. Please try again.', 'error');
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

  const canViewTranscript = ['advisingStudent', 'advisor', 'coordinator'].includes(user.role);

  const navButton = (key, label) => (
    <button
      type="button"
      className={page === key ? 'active' : ''}
      onClick={() => setPage(key)}
    >
      {label}
    </button>
  );
  const scheduleNavItem = (key, label) => <button
    type="button"
    key={key}
    className={`schedule-nav-item${page === key ? ' active' : ''}`}
    aria-current={page === key ? 'page' : undefined}
    onClick={() => { setPage(key); setScheduleExpanded(true); }}
  >{label}</button>;

  let workspace;

  if (page === 'academic-setup' && user.role === 'administrator') {
    workspace = <AdminWorkspace />;
  } else if (page === 'registered-courses' && ['normalStudent', 'advisingStudent', 'advisor', 'coordinator', 'administrator'].includes(user.role)) {
    workspace = <RegisteredCourses user={user} />;
  } else if (page === 'slot-changes' && user.role === 'advisingStudent') {
    workspace = <SlotChange user={user} />;
  } else if (page === 'schedule-swap' && user.role === 'normalStudent') {
    workspace = <ScheduleSwap user={user} />;
  } else if (page === 'scheduling-requests' && ['normalStudent', 'advisingStudent'].includes(user.role)) {
    workspace = <SchedulingMyRequests user={user} />;
  } else if (page === 'schedules') {
    workspace = <Schedules user={user} />;
  } else if (page === 'transcript' && canViewTranscript) {
    workspace = <Transcript user={user} />;
  } else if (page === 'preferences' && user.role === 'advisingStudent') {
    workspace = <SchedulingPreferences />;
  } else if (page === 'graduation-plan' && user.role === 'advisingStudent') {
    workspace = <StudentGraduationPlan />;
  } else if (page === 'students' && canManageStudents) {
    workspace = <StudentDirectory />;
  } else if (page === 'workflows' && user.role === 'coordinator') {
    workspace = <CoordinatorWorkflows />;
  } else if (page === 'schedule-history' && canManageStudents) {
    workspace = <ScheduleHistory />;
  } else if (page === 'service-requests' && ['normalStudent', 'advisingStudent'].includes(user.role)) {
    workspace = <StudentRequests user={user} />;
  } else if (page === 'advisors' && user.role === 'coordinator') {
    workspace = <AdvisorManagement />;
  } else if (page === 'advisor-students' && user.role === 'advisor') {
    workspace = <AdvisorStudents user={user} />;
  } else if (page === 'slot-change-requests' && user.role === 'advisor') {
    workspace = <AdvisorSlotChanges user={user} />;
  } else if (page === 'slot-change-requests' && user.role === 'coordinator') {
    workspace = <AdvisorSlotChanges user={user} />;
  } else if (page === 'extra-hours-financial' && ['coordinator', 'administrator'].includes(user.role)) {
    workspace = <ExtraHoursFinancialRecords user={user} />;
  } else if (page === 'profile') {
    workspace = <ProfilePage />;
  } else if (page === 'notifications') {
    workspace = <NotificationsPage />;
  } else if (page === 'wallet' && user.role === 'advisingStudent') {
    workspace = <WalletPage />;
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

          <button type="button" className={`schedule-nav-toggle${['schedules', 'schedule-swap', 'scheduling-requests', 'registered-courses', 'slot-changes', 'preferences', 'slot-change-requests'].includes(page) ? ' active' : ''}`} aria-expanded={scheduleExpanded} onClick={() => setScheduleExpanded((expanded) => !expanded)}>
            <span>Schedule</span><span className={`schedule-nav-chevron${scheduleExpanded ? ' is-open' : ''}`} aria-hidden="true">⌄</span>
          </button>
          {scheduleExpanded && <div className="schedule-nav-items">{getScheduleNavigationItems(user.role).map(([key, label]) => scheduleNavItem(key, label))}</div>}
          {user.role === 'advisingStudent' &&
            navButton('graduation-plan', 'Graduation plan')}

          {canViewTranscript && navButton('transcript', 'Transcript')}

          {user.role === 'administrator' &&
            navButton('academic-setup', 'Academic setup')}

          {canManageStudents &&
            navButton('students', 'Student directory')}
          {user.role === 'coordinator' && navButton('workflows', 'Workflow dashboard')}
          {canManageStudents && navButton('schedule-history', 'Schedule history')}
          {['normalStudent', 'advisingStudent'].includes(user.role) && navButton('service-requests', 'Student services')}

          {user.role === 'coordinator' &&
            navButton('advisors', 'Advisor management')}
          {canManageStudents && navButton('extra-hours-financial', 'Extra-hours finances')}
          {user.role === 'advisor' &&
            navButton('advisor-students', 'My advising students')}
          {navButton('profile', 'My profile')}
          {navButton('notifications', 'Notifications')}
          {user.role === 'advisingStudent' && navButton('wallet', 'Wallet')}
        </nav>

        <div className="sidebar-account">
          <span>{user.fullName || user.email}</span>
          <button onClick={handleLogout} className="btn-logout">
            Sign out
          </button>
        </div>
      </div>

      <main className="main-content"><header className="dashboard-topbar"><div className="dashboard-user-summary"><strong>{user.username || user.fullName || user.email?.split('@')[0] || 'User'}</strong><span>{roleLabel}</span></div></header>{workspace}</main>
    </div>
  );
};

function App() {
  return <Router><ConfirmationProvider><Routes><Route path="/" element={<Login />} /><Route path="/forgot-password" element={<ForgotPassword />} /><Route path="/reset-password" element={<ResetPassword />} /><Route path="/dashboard" element={<Dashboard />} /></Routes></ConfirmationProvider></Router>;
}

export default App;
