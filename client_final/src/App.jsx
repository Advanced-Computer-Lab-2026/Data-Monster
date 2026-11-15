import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import ExtraHoursRequests from './pages/ExtraHoursRequests.jsx';
import ExitExamRequests from './pages/ExitExamRequests.jsx';
import GraduationPlansList from './pages/GraduationPlansList.jsx';
import ScheduleHistory from './pages/ScheduleHistory.jsx';
import StudentRequests from './pages/StudentRequests.jsx';
import AdvisorSlotChanges from './pages/AdvisorSlotChanges.jsx';
import ExtraHoursFinancialRecords from './pages/ExtraHoursFinancialRecords.jsx';
import StudentGraduationPlan from './pages/StudentGraduationPlan.jsx';
import ScheduleSwap from './pages/ScheduleSwap.jsx';
import SchedulingMyRequests from './pages/SchedulingMyRequests.jsx';
import { getScheduleNavigationItems } from './utils/scheduleNavigation.js';
import ConfirmationProvider, { useConfirmation } from './components/ConfirmationProvider.jsx';
import StudentDashboard from './pages/StudentDashboard.jsx';
import StaffDashboard from './pages/StaffDashboard.jsx';

function NavigationIcon({ name }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
  const shapes = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    schedule: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3M14 14h2M8 17h3"/></>,
    schedules: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3M14 14h2M8 17h3"/></>,
    'registered-courses': <><path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h4"/><path d="M4 6v15"/></>,
    'schedule-swap': <><path d="M4 7h15l-3-3M20 17H5l3 3"/></>,
    'scheduling-requests': <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/></>,
    'slot-changes': <><path d="M4 7h15l-3-3M20 17H5l3 3M8 12h8"/></>,
    preferences: <><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="11" cy="18" r="2"/></>,
    'graduation-plan': <><path d="m2 9 10-5 10 5-10 5L2 9Z"/><path d="M6 11v5c3 3 9 3 12 0v-5M22 9v6"/></>,
    transcript: <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/></>,
    'service-requests': <><path d="M4 5h16v14H4zM8 9h8M8 13h5M8 17h3"/></>,
    students: <><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5"/></>,
    workflows: <><rect x="3" y="3" width="7" height="6" rx="1"/><rect x="14" y="15" width="7" height="6" rx="1"/><rect x="3" y="15" width="7" height="6" rx="1"/><path d="M10 6h3a2 2 0 0 1 2 2v7M10 18h4"/></>,
    'academic-setup': <><path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h4"/><path d="M7 2v4M17 2v4"/></>,
    'schedule-history': <><path d="M4 5h16v16H4zM8 3v4M16 3v4M4 10h16"/><path d="M8 14h3M8 17h6"/></>,
    advisors: <><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M17 8h4M19 6v4M17 15a5 5 0 0 1 4 5"/></>,
    'extra-hours-financial': <><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M7 15h4M16 14v4M14 16h4"/></>,
    'workflow-advising': <><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M17 8h4M17 12h4M17 16h4"/></>,
    'workflow-removals': <><path d="M4 5h16v14H4zM8 9h8M8 13h5M8 17h3"/><path d="M17 12v4M17 18h.01"/></>,
    'workflow-requests': <><path d="M4 5h16v14H4zM8 9h8M8 13h5M8 17h3"/></>,
    'workflow-extra-hours': <><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M12 12v6M9 15h6"/></>,
    'workflow-exit-exams': <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5"/><path d="m15 17 2 2 4-4"/></>,
    'workflow-graduation-plans': <><path d="m2 9 10-5 10 5-10 5L2 9Z"/><path d="M6 11v5c3 3 9 3 12 0v-5M22 9v6"/></>,
    'advisor-students': <><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M17 8h4M17 12h4M17 16h4"/></>,
    'slot-change-requests': <><path d="M4 7h15l-3-3M20 17H5l3 3M8 12h8"/><circle cx="12" cy="12" r="9"/></>,
    profile: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
    notifications: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    wallet: <><rect x="3" y="6" width="18" height="15" rx="2"/><path d="M3 9h18M16 15h2"/></>,
    collapse: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M14 12h4M16 10l2 2-2 2"/></>,
  };
  return <svg className="navigation-icon" viewBox="0 0 24 24" aria-hidden="true" {...common}>{shapes[name] || shapes.overview}</svg>;
}

function AccountIcon({ name }) {
  return name === 'profile'
    ? <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
    : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M21 4v16"/></svg>;
}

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
  const [requestsExpanded, setRequestsExpanded] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef(null);

  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) setProfileMenuOpen(false);
    };
    const closeOnEscape = (event) => { if (event.key === 'Escape') setProfileMenuOpen(false); };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [profileMenuOpen]);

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

  const navigateWorkspacePage = (targetPage) => {
    setPage(targetPage);
    if (getScheduleNavigationItems(user.role).some(([key]) => key === targetPage)) setScheduleExpanded(true);
    if (['workflow-removals', 'workflow-requests', 'workflow-extra-hours', 'workflow-exit-exams', 'workflow-graduation-plans'].includes(targetPage)) setRequestsExpanded(true);
  };

  const navButton = (key, label) => (
    <button
      type="button"
      className={`${page === key ? 'active' : ''} has-navigation-icon`}
      title={sidebarCollapsed ? label : undefined}
      aria-label={sidebarCollapsed ? label : undefined}
      onClick={() => setPage(key)}
    >
      <NavigationIcon name={key} /><span className="navigation-label">{label}</span>
    </button>
  );
  const scheduleNavItem = (key, label) => <button
    type="button"
    key={key}
    className={`schedule-nav-item has-navigation-icon${page === key ? ' active' : ''}`}
    aria-current={page === key ? 'page' : undefined}
    title={sidebarCollapsed ? label : undefined}
    aria-label={sidebarCollapsed ? label : undefined}
    onClick={() => { navigateWorkspacePage(key); setScheduleExpanded(true); }}
  ><NavigationIcon name={key} /><span className="navigation-label">{label}</span></button>;
  const requestNavItem = (key, label) => <button type="button" key={key} className={`schedule-nav-item has-navigation-icon${page === key ? ' active' : ''}`} aria-current={page === key ? 'page' : undefined} title={sidebarCollapsed ? label : undefined} aria-label={sidebarCollapsed ? label : undefined} onClick={() => { navigateWorkspacePage(key); setRequestsExpanded(true); }}><NavigationIcon name={key} /><span className="navigation-label">{label}</span></button>;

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
    workspace = <CoordinatorWorkflows section="overview" onNavigate={navigateWorkspacePage} />;
  } else if (page === 'workflow-advising' && user.role === 'coordinator') {
    workspace = <CoordinatorWorkflows section="advising" />;
  } else if (page === 'workflow-swaps' && user.role === 'coordinator') {
    workspace = <CoordinatorWorkflows section="swaps" />;
  } else if (page === 'workflow-requests' && user.role === 'coordinator') {
    workspace = <CoordinatorWorkflows section="requests" />;
  } else if (page === 'workflow-removals' && user.role === 'coordinator') {
    workspace = <CoordinatorWorkflows section="removals" />;
  } else if (page === 'workflow-extra-hours' && user.role === 'coordinator') {
    workspace = <ExtraHoursRequests />;
  } else if (page === 'workflow-exit-exams' && user.role === 'coordinator') {
    workspace = <ExitExamRequests />;
  } else if (page === 'workflow-graduation-plans' && user.role === 'coordinator') {
    workspace = <GraduationPlansList role="coordinator" />;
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
  } else if (page === 'overview' && ['normalStudent', 'advisingStudent'].includes(user.role)) {
    workspace = <StudentDashboard user={user} onNavigate={navigateWorkspacePage} />;
  } else if (page === 'overview' && ['advisor', 'coordinator', 'administrator'].includes(user.role)) {
    workspace = <StaffDashboard user={user} onNavigate={navigateWorkspacePage} />;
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
    <div className={`dashboard-layout${sidebarCollapsed ? ' is-collapsed' : ''}`}>
      <div className="sidebar">
        <div className="sidebar-brand-row"><div className="sidebar-logo">GUC PORTAL</div><button type="button" className="sidebar-collapse-toggle" onClick={() => setSidebarCollapsed((value) => !value)} aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'} aria-expanded={!sidebarCollapsed}><NavigationIcon name="collapse" /></button></div>

        <nav className="dashboard-nav" aria-label="Main navigation">
          {navButton('overview', 'Dashboard')}

          <button type="button" className={`schedule-nav-toggle has-navigation-icon${['schedules', 'schedule-swap', 'scheduling-requests', 'registered-courses', 'slot-changes', 'preferences', 'slot-change-requests'].includes(page) ? ' active' : ''}`} title={sidebarCollapsed ? 'Schedule' : undefined} aria-label={sidebarCollapsed ? 'Schedule' : undefined} aria-expanded={scheduleExpanded} onClick={() => setScheduleExpanded((expanded) => !expanded)}>
            <NavigationIcon name="schedule" /><span className="navigation-label">Schedule</span><span className={`schedule-nav-chevron${scheduleExpanded ? ' is-open' : ''}`} aria-hidden="true" />
          </button>
          {scheduleExpanded && <div className="schedule-nav-items">{getScheduleNavigationItems(user.role).map(([key, label]) => scheduleNavItem(key, label))}</div>}
          {user.role === 'advisingStudent' &&
            navButton('graduation-plan', 'Graduation plan')}

          {canViewTranscript && navButton('transcript', 'Transcript')}

          {user.role === 'administrator' &&
            navButton('academic-setup', 'Academic setup')}

          {canManageStudents &&
            navButton('students', 'Student directory')}
          {user.role === 'coordinator' && <>
            {navButton('workflows', 'Workflow dashboard')}
            {navButton('workflow-advising', 'Advising Student Workflow')}
            {navButton('workflow-swaps', 'Normal-student group swaps')}
            <button type="button" className={`schedule-nav-toggle has-navigation-icon${['workflow-removals', 'workflow-requests', 'workflow-extra-hours', 'workflow-exit-exams', 'workflow-graduation-plans'].includes(page) ? ' active' : ''}`} title={sidebarCollapsed ? 'Requests' : undefined} aria-label={sidebarCollapsed ? 'Requests' : undefined} aria-expanded={requestsExpanded} onClick={() => setRequestsExpanded((expanded) => !expanded)}>
              <NavigationIcon name="workflow-requests"/><span className="navigation-label">Requests</span><span className={`schedule-nav-chevron${requestsExpanded ? ' is-open' : ''}`} aria-hidden="true" />
            </button>
            {requestsExpanded && <div className="schedule-nav-items">{[
              ['workflow-removals', 'Mandatory-course Removal Requests'],
              ['workflow-requests', 'Other Requests'],
              ['workflow-extra-hours', 'Extra Hours Requests'],
              ['workflow-exit-exams', 'Exit Exam Requests'],
              ['workflow-graduation-plans', 'Submitted Graduation Plans']
            ].map(([key, label]) => requestNavItem(key, label))}</div>}
          </>}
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

      </div>

      <main className="main-content"><header className="dashboard-topbar"><div className="dashboard-profile-menu" ref={profileMenuRef}><button type="button" className="dashboard-profile-trigger" aria-haspopup="menu" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen((open) => !open)}><span className="dashboard-profile-avatar"><AccountIcon name="profile" /></span><span className="dashboard-user-summary"><strong>{user.fullName || user.username || user.email?.split('@')[0] || 'User'}</strong><span>{roleLabel}</span></span><span className="profile-menu-chevron" aria-hidden="true" /></button>{profileMenuOpen && <div className="dashboard-profile-dropdown" role="menu"><button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); setPage('profile'); }}><AccountIcon name="profile" />View Profile</button><button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); handleLogout(); }}><AccountIcon name="logout" />Sign Out</button></div>}</div></header><div className="workspace-frame">{workspace}</div></main>
    </div>
  );
};

function App() {
  return <Router><ConfirmationProvider><Routes><Route path="/" element={<Login />} /><Route path="/forgot-password" element={<ForgotPassword />} /><Route path="/reset-password" element={<ResetPassword />} /><Route path="/dashboard" element={<Dashboard />} /></Routes></ConfirmationProvider></Router>;
}

export default App;
