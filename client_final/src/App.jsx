import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Login from './pages/Login.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import api, { adminApi } from './services/api.js';
import './App.css';
import { ProfilePage, NotificationsPage, WalletPage } from './pages/SelfService.jsx';
import { getScheduleNavigationItems } from './utils/scheduleNavigation.js';
import ConfirmationProvider, { useConfirmation } from './components/ConfirmationProvider.jsx';
import { getUnreadNotificationCount } from './utils/studentDashboard.js';
import useDialogFocus from './hooks/useDialogFocus.js';
import groupChatIcon from './assets/group-chat-icon.png';

const AcademicTerms = lazy(() => import('./pages/AcademicTerms.jsx'));
const CourseOfferings = lazy(() => import('./pages/CourseOfferings.jsx'));
const CourseCsvImport = lazy(() => import('./pages/CourseCsvImport.jsx'));
const StudentDirectory = lazy(() => import('./pages/StudentDirectory.jsx'));
const AdvisorManagement = lazy(() => import('./pages/AdvisorManagement.jsx'));
const Schedules = lazy(() => import('./pages/Schedules.jsx'));
const RegisteredCourses = lazy(() => import('./pages/RegisteredCourses.jsx'));
const SlotChange = lazy(() => import('./pages/SlotChange.jsx'));
const Transcript = lazy(() => import('./pages/Transcript.jsx'));
const SchedulingPreferences = lazy(() => import('./pages/SchedulingPreferences.jsx'));
const AdvisorStudents = lazy(() => import('./pages/AdvisorStudents.jsx'));
const CoordinatorWorkflows = lazy(() => import('./pages/CoordinatorWorkflows.jsx'));
const ExtraHoursRequests = lazy(() => import('./pages/ExtraHoursRequests.jsx'));
const ExitExamRequests = lazy(() => import('./pages/ExitExamRequests.jsx'));
const GraduationPlansList = lazy(() => import('./pages/GraduationPlansList.jsx'));
const ScheduleHistory = lazy(() => import('./pages/ScheduleHistory.jsx'));
const StudentRequests = lazy(() => import('./pages/StudentRequests.jsx'));
const AdvisorSlotChanges = lazy(() => import('./pages/AdvisorSlotChanges.jsx'));
const ExtraHoursFinancialRecords = lazy(() => import('./pages/ExtraHoursFinancialRecords.jsx'));
const StudentGraduationPlan = lazy(() => import('./pages/StudentGraduationPlan.jsx'));
const ScheduleSwap = lazy(() => import('./pages/ScheduleSwap.jsx'));
const StudentDashboard = lazy(() => import('./pages/StudentDashboard.jsx'));
const StaffDashboard = lazy(() => import('./pages/StaffDashboard.jsx'));
const FaqPage = lazy(() => import('./pages/FaqPage.jsx'));
const FaqReports = lazy(() => import('./pages/FaqReports.jsx'));
const GroupChat = lazy(() => import('./pages/GroupChat.jsx'));

function NavigationIcon({ name }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
  const shapes = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    schedule: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/><circle cx="12" cy="15" r="3.5"/><path d="M12 13v2l1.5 1"/></>,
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
    chat: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H7l-4 2v-5.5A7.5 7.5 0 0 1 10.5 8h2A7.5 7.5 0 0 1 20 15.5z" transform="translate(0 -4)"/><path d="M8 8h8M8 12h5"/></>,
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
function AcademicTabLoading({ tab }) {
  const labels = { courses: 'course catalogue', terms: 'academic terms', offerings: 'course offerings', import: 'course import' };
  return <div className="academic-tab-loading" role="status" aria-live="polite">
    <span className="academic-tab-loading-spinner" aria-hidden="true" />
    <span><strong>Loading {labels[tab] || 'academic setup'}</strong><small>Preparing this section…</small></span>
  </div>;
}

function AdminWorkspace() {
  const { requestConfirmation } = useConfirmation();
  const [tab, setTab] = useState('courses');
  const [courses, setCourses] = useState([]);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [courseFormOpen, setCourseFormOpen] = useState(false);
  const [course, setCourse] = useState({ code: '', name: '', creditHours: '', category: 'core', faculty: 'MET', major: '', recommendedSemester: '', offeringSeasons: [], prerequisiteCodes: '' });
  const courseFormRef = useDialogFocus(courseFormOpen, () => setCourseFormOpen(false));
  const courseDetailsRef = useDialogFocus(Boolean(selectedCourse), () => { setSelectedCourse(null); setEditDraft(null); });

  const loadData = useCallback(async () => {
    try {
      const courseResult = await adminApi.get('/courses');
      setCourses(courseResult.data.courses);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load administrator data.');
    } finally { setCoursesLoading(false); }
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
      setCourseFormOpen(false);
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

  const field = (label, value, onChange, props = {}) => (
    <label className="admin-field" key={label}>{label}<input value={value} onChange={onChange} required {...props} /></label>
  );

  const handleTabKeyDown = (event) => {
    const tabs = [...event.currentTarget.parentElement.querySelectorAll('[role="tab"]')];
    const currentIndex = tabs.indexOf(event.currentTarget);
    const nextIndex = event.key === 'ArrowRight' ? (currentIndex + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (currentIndex - 1 + tabs.length) % tabs.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    tabs[nextIndex].focus();
    tabs[nextIndex].click();
  };

  return <section className="admin-workspace administrator-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">ADMINISTRATION</span><h2>Academic setup</h2><p>Manage the MET and DMET course catalogue and academic term dates.</p></div></div>
    <div className="admin-tabs" role="tablist" aria-label="Academic setup sections">
      <button id="admin-tab-courses" type="button" role="tab" aria-selected={tab === 'courses'} aria-controls="admin-panel" tabIndex={tab === 'courses' ? 0 : -1} className={tab === 'courses' ? 'active' : ''} onKeyDown={handleTabKeyDown} onClick={() => { setTab('courses'); setMessage(''); }}>Course catalogue</button>
      <button id="admin-tab-terms" type="button" role="tab" aria-selected={tab === 'terms'} aria-controls="admin-panel" tabIndex={tab === 'terms' ? 0 : -1} className={tab === 'terms' ? 'active' : ''} onKeyDown={handleTabKeyDown} onClick={() => { setTab('terms'); setMessage(''); }}>Academic terms</button>
      <button id="admin-tab-offerings" type="button" role="tab" aria-selected={tab === 'offerings'} aria-controls="admin-panel" tabIndex={tab === 'offerings' ? 0 : -1} className={tab === 'offerings' ? 'active' : ''} onKeyDown={handleTabKeyDown} onClick={() => { setTab('offerings'); setMessage(''); }}>Course offerings</button>
      <button id="admin-tab-import" type="button" role="tab" aria-selected={tab === 'import'} aria-controls="admin-panel" tabIndex={tab === 'import' ? 0 : -1} className={tab === 'import' ? 'active' : ''} onKeyDown={handleTabKeyDown} onClick={() => { setTab('import'); setMessage(''); }}>Import courses</button>
    </div>
    {message && <div className="admin-message" role="status">{message}</div>}

    <div id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${tab}`} tabIndex={0}>
    <Suspense fallback={<AcademicTabLoading tab={tab} />}>
    {tab === 'courses' && coursesLoading ? <AcademicTabLoading tab={tab} /> : tab === 'offerings' ? <CourseOfferings /> : tab === 'import' ? <CourseCsvImport /> : tab === 'terms' ? <AcademicTerms /> : <div className="academic-setup-content">
      {courseFormOpen && <div className="filter-menu-overlay academic-setup-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCourseFormOpen(false); }}><aside ref={courseFormRef} tabIndex={-1} className="filter-menu-panel academic-setup-drawer" role="dialog" aria-modal="true" aria-labelledby="add-course-drawer-title"><header className="filter-menu-header"><div><span className="admin-eyebrow">COURSE CATALOGUE</span><h2 id="add-course-drawer-title">Add a course</h2><p>Core, elective and humanities courses share this catalogue.</p></div><button type="button" className="filter-menu-close" aria-label="Close add course panel" onClick={() => setCourseFormOpen(false)}>×</button></header><div className="academic-setup-drawer-content">
      <form className="admin-form" onSubmit={createCourse}>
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
      </form></div></aside></div>}
      <div className="admin-card">
        <div className="admin-card-title academic-setup-card-heading"><div><h3>Course catalogue</h3><p>{courses.length} courses</p></div><button type="button" className="admin-primary" onClick={() => setCourseFormOpen(true)}>Add a course</button></div>
        <div className="admin-course-list academic-catalogue-list">{courses.map((item) => <button key={item._id} className={`admin-course-row ${selectedCourse?._id === item._id ? 'selected' : ''}`} onClick={() => { setSelectedCourse(item); setEditDraft(null); }}><span><strong>{item.code}</strong><small>{item.name}</small></span><span className="admin-tag">{item.category}</span></button>)}{!courses.length && <p className="admin-empty">No courses are in the catalogue yet.</p>}</div>
      </div>
      {selectedCourse && <div className="filter-menu-overlay academic-setup-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSelectedCourse(null); setEditDraft(null); } }}><aside ref={courseDetailsRef} tabIndex={-1} className="filter-menu-panel academic-setup-drawer academic-course-details-drawer" role="dialog" aria-modal="true" aria-labelledby="course-details-title"><header className="filter-menu-header"><div><span className="admin-eyebrow">COURSE DETAILS</span><h2 id="course-details-title">{selectedCourse.code}</h2><p>{selectedCourse.name}</p></div><button type="button" className="filter-menu-close" aria-label="Close course details" onClick={() => { setSelectedCourse(null); setEditDraft(null); }}>×</button></header><div className="academic-setup-drawer-content"><div className="admin-course-detail academic-course-detail-panel-content"><dl><div><dt>Credit hours</dt><dd>{selectedCourse.creditHours}</dd></div><div><dt>Type</dt><dd>{selectedCourse.category}</dd></div><div><dt>Faculty / major</dt><dd>{selectedCourse.faculty} / {selectedCourse.major}</dd></div><div><dt>Recommended semester</dt><dd>{selectedCourse.recommendedSemester || 'Not specified'}</dd></div><div><dt>Offering season</dt><dd>{selectedCourse.offeringSeasons?.join(', ') || 'Not specified'}</dd></div><div><dt>Prerequisites</dt><dd>{selectedCourse.prerequisiteCodes?.join(', ') || 'None'}</dd></div></dl>
          {!editDraft ? <div className="admin-course-actions"><button className="admin-primary" onClick={startCourseEdit}>Edit course</button><button className="admin-danger" disabled={busy} onClick={removeCourse}>Delete course</button></div> : <form className="admin-edit-form" onSubmit={saveCourseEdit}><h4>Edit course</h4><div className="admin-form-grid">{field('Course code', editDraft.code, (e) => setEditDraft({ ...editDraft, code: e.target.value }))}{field('Course name', editDraft.name, (e) => setEditDraft({ ...editDraft, name: e.target.value }))}{field('Credit hours', editDraft.creditHours, (e) => setEditDraft({ ...editDraft, creditHours: e.target.value }), { type: 'number', min: 0, step: '0.5' })}<label className="admin-field">Course type<select value={editDraft.category} onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value })}><option value="core">Core</option><option value="elective">Elective</option><option value="huma">Huma</option></select></label>{field('Faculty', editDraft.faculty, (e) => setEditDraft({ ...editDraft, faculty: e.target.value }))}{field('Major', editDraft.major, (e) => setEditDraft({ ...editDraft, major: e.target.value }))}{field('Recommended semester', editDraft.recommendedSemester, (e) => setEditDraft({ ...editDraft, recommendedSemester: e.target.value }), { type: 'number', min: 1, max: 10, required: false })}{field('Prerequisites (comma separated)', editDraft.prerequisiteCodes, (e) => setEditDraft({ ...editDraft, prerequisiteCodes: e.target.value }), { required: false })}</div><fieldset className="admin-season"><legend>Offering seasons</legend>{seasons.map((season) => <label key={season}><input type="checkbox" checked={editDraft.offeringSeasons.includes(season)} onChange={(e) => setEditDraft({ ...editDraft, offeringSeasons: e.target.checked ? [...editDraft.offeringSeasons, season] : editDraft.offeringSeasons.filter((item) => item !== season) })} />{season}</label>)}</fieldset><div className="admin-course-actions"><button className="admin-primary" disabled={busy}>Save course</button><button className="admin-secondary" type="button" onClick={() => setEditDraft(null)}>Cancel</button></div></form>}
        </div></div></aside></div>}
    </div>}
    </Suspense>
    </div>
  </section>;
}

const Dashboard = () => {
  const { notify } = useConfirmation();
  const [user, setUser] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('user')); } catch { return null; }
  });
  const isStudent = ['normalStudent', 'advisingStudent'].includes(user?.role);
  const roleLabel = user?.role
    ? user.role.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase())
    : 'User';
  const studentProfileLabel = [user?.faculty, user?.major].filter(Boolean).join(' · ') || user?.studentId || '';

  const [page, setPage] = useState(() => new URLSearchParams(window.location.search).get('page') === 'service-requests' ? 'service-requests' : 'overview');
  const [advisorChatStudent, setAdvisorChatStudent] = useState(null);
  useEffect(() => {
    if (page !== 'service-requests') return undefined;
    const previousTitle = document.title;
    document.title = 'Service requests | GUC Portal';
    return () => { document.title = previousTitle; };
  }, [page]);
  const [scheduleExpanded, setScheduleExpanded] = useState(false);
  const [requestsExpanded, setRequestsExpanded] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('guc-sidebar-collapsed') === 'true');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [notificationsError, setNotificationsError] = useState('');
  const unreadNotificationCount = getUnreadNotificationCount(notifications);
  const profileMenuRef = useRef(null);

  useEffect(() => {
    let active = true;
    const refreshNotifications = () => {
      setNotificationsLoading(true);
      api.get('/notifications').then(({ data }) => {
        if (active) { setNotifications(data.notifications || []); setNotificationsError(''); }
      }).catch(() => { if (active) setNotificationsError('Notifications could not be loaded.'); })
        .finally(() => { if (active) setNotificationsLoading(false); });
    };
    refreshNotifications();
    const notificationInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshNotifications();
    }, 30000);
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') refreshNotifications(); };
    window.addEventListener('portal:notification-read', refreshNotifications);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(notificationInterval);
      window.removeEventListener('portal:notification-read', refreshNotifications);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [page]);

  useEffect(() => {
    localStorage.setItem('guc-sidebar-collapsed', String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!isStudent) return undefined;
    let active = true;
    api.get('/me').then(({ data }) => {
      if (!active || !data.profile) return;
      const nextUser = { ...(JSON.parse(sessionStorage.getItem('user')) || {}), ...data.profile };
      setUser(nextUser);
      sessionStorage.setItem('user', JSON.stringify(nextUser));
    }).catch(() => {});
    return () => { active = false; };
  }, [isStudent]);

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
      sessionStorage.removeItem('user');
      sessionStorage.removeItem('authToken');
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

  const canViewTranscript = ['normalStudent', 'advisingStudent', 'advisor', 'coordinator'].includes(user.role);

  const navigateWorkspacePage = (targetPage) => {
    setPage(targetPage);
    if (targetPage === 'scheduling-requests' || getScheduleNavigationItems(user.role).some(([key]) => key === targetPage)) setScheduleExpanded(true);
    if (['workflow-removals', 'workflow-requests', 'workflow-extra-hours', 'workflow-exit-exams', 'workflow-graduation-plans'].includes(targetPage)) setRequestsExpanded(true);
  };

  const navButton = (key, label) => (
    <button
      type="button"
      className={`${page === key ? 'active' : ''} has-navigation-icon`}
      aria-current={page === key ? 'page' : undefined}
      title={label}
      aria-label={label}
      data-tooltip={label}
      onClick={() => setPage(key)}
    >
      <NavigationIcon name={key} /><span className="navigation-label">{label}</span>
    </button>
  );
  const scheduleNavItem = (key, label) => <button
    type="button"
    key={key}
    className={`schedule-nav-item has-navigation-icon${key === 'schedules' ? ' schedule-management-nav-item' : ''}${page === key ? ' active' : ''}`}
    aria-current={page === key ? 'page' : undefined}
    title={label}
    aria-label={label}
    data-tooltip={label}
    onClick={() => { navigateWorkspacePage(key); setScheduleExpanded(true); }}
  ><NavigationIcon name={key} /><span className="navigation-label">{label}</span></button>;
  const requestNavItem = (key, label) => <button type="button" key={key} className={`schedule-nav-item has-navigation-icon${page === key ? ' active' : ''}`} aria-current={page === key ? 'page' : undefined} title={label} aria-label={label} data-tooltip={label} onClick={() => { navigateWorkspacePage(key); setRequestsExpanded(true); }}><NavigationIcon name={key} /><span className="navigation-label">{label}</span></button>;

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
    workspace = <Schedules key={page} user={user} initialStudentTab="requests" />;
  } else if (page === 'schedules') {
    workspace = <Schedules key={page} user={user} />;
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
    workspace = <AdvisorStudents user={user} onContactStudent={(student) => { setAdvisorChatStudent(student); setPage('advisor-chat'); }} />;
  } else if (page === 'advisor-chat' && ['advisingStudent', 'advisor'].includes(user.role)) {
    workspace = <GroupChat key={user.role === 'advisor' ? `advisor-${advisorChatStudent?.id || 'unknown'}` : 'student-advisor'} user={user} advisorConversation studentId={user.role === 'advisor' ? advisorChatStudent?.id : undefined} contactName={advisorChatStudent?.fullName} />;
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
  } else if (page === 'faq' && ['normalStudent', 'advisingStudent', 'advisor', 'coordinator'].includes(user.role)) {
    workspace = <FaqPage user={user} />;
  } else if (page === 'faq-reports' && user.role === 'administrator') {
    workspace = <FaqReports />;
  } else if (page === 'group-chat' && ['normalStudent', 'advisingStudent', 'advisor', 'coordinator', 'administrator'].includes(user.role)) {
    workspace = <GroupChat user={user} />;
  } else if (page === 'wallet' && ['normalStudent', 'advisingStudent'].includes(user.role)) {
    workspace = <WalletPage />;
  } else if (page === 'overview' && ['normalStudent', 'advisingStudent'].includes(user.role)) {
    workspace = <StudentDashboard user={user} onNavigate={navigateWorkspacePage} notifications={notifications} notificationsLoading={notificationsLoading} notificationError={notificationsError} onNotificationUpdated={(updated) => setNotifications((current) => current.map((item) => item._id === updated._id ? updated : item))} />;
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
    <div className={`dashboard-layout role-${user.role}${sidebarCollapsed ? ' is-collapsed' : ''}`}>
      <div className="sidebar">
        <div className="sidebar-brand-row"><div className="sidebar-logo">GUC PORTAL</div><button type="button" className="sidebar-collapse-toggle" onClick={() => setSidebarCollapsed((value) => !value)} aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'} title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'} data-tooltip={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'} aria-expanded={!sidebarCollapsed}><NavigationIcon name="collapse" /></button></div>

        <nav className="dashboard-nav" aria-label="Main navigation">
          {navButton('overview', 'Dashboard')}

          {isStudent ? navButton('schedules', 'My Schedule') : <>
            <button type="button" className={`schedule-nav-toggle has-navigation-icon${['schedules', 'schedule-swap', 'scheduling-requests', 'registered-courses', 'slot-changes', 'preferences', 'slot-change-requests'].includes(page) ? ' contains-active' : ''}`} title="Schedule" aria-label="Schedule" data-tooltip="Schedule" aria-expanded={scheduleExpanded} onClick={() => setScheduleExpanded((expanded) => !expanded)}>
              <NavigationIcon name="schedule" /><span className="navigation-label">Schedule</span><span className={`schedule-nav-chevron${scheduleExpanded ? ' is-open' : ''}`} aria-hidden="true" />
            </button>
            {scheduleExpanded && <div className="schedule-nav-items">{getScheduleNavigationItems(user.role).map(([key, label]) => scheduleNavItem(key, label))}</div>}
          </>}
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
            <button type="button" className={`schedule-nav-toggle has-navigation-icon${['workflow-removals', 'workflow-requests', 'workflow-extra-hours', 'workflow-exit-exams', 'workflow-graduation-plans'].includes(page) ? ' contains-active' : ''}`} title="Requests" aria-label="Requests" data-tooltip="Requests" aria-expanded={requestsExpanded} onClick={() => setRequestsExpanded((expanded) => !expanded)}>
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
          {user.role === 'coordinator' &&
            navButton('advisors', 'Advisor management')}
          {canManageStudents && navButton('extra-hours-financial', 'Extra-hours finances')}
          {user.role === 'advisor' &&
            navButton('advisor-students', 'My advising students')}
        </nav>

      </div>

      <main className="main-content"><header className="dashboard-topbar"><div className="dashboard-topbar-actions">{['normalStudent','advisingStudent','advisor','coordinator','administrator'].includes(user.role) && <button type="button" className="dashboard-chat-trigger" aria-label="Group chat" title="Group chat" onClick={() => { setPage('group-chat'); setProfileMenuOpen(false); }}><img src={groupChatIcon} alt="" /></button>}{user.role === 'advisingStudent' && <button type="button" className="dashboard-faq-trigger dashboard-contact-advisor" onClick={() => { setPage('advisor-chat'); setProfileMenuOpen(false); }}><NavigationIcon name="chat" /><span>Contact advisor</span></button>}{user.role === 'administrator' && <button type="button" className="dashboard-faq-trigger faq-reports-trigger" onClick={() => setPage('faq-reports')}>FAQ reports</button>}{['normalStudent', 'advisingStudent', 'advisor', 'coordinator'].includes(user.role) && <button type="button" className="dashboard-faq-trigger" aria-label="Frequently asked questions" title="Frequently asked questions" onClick={() => { setPage('faq'); setProfileMenuOpen(false); }}><span aria-hidden="true">FAQ</span></button>}<button type="button" className="dashboard-notifications-trigger" aria-label={unreadNotificationCount ? `Notifications, ${unreadNotificationCount} unread` : 'Notifications'} title="Notifications" onClick={() => { setPage('notifications'); setProfileMenuOpen(false); }}><NavigationIcon name="notifications" />{unreadNotificationCount > 0 && <span className="dashboard-notifications-count">{unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}</span>}</button><div className="dashboard-profile-menu" ref={profileMenuRef}><button type="button" className="dashboard-profile-trigger" aria-expanded={profileMenuOpen} aria-controls="dashboard-profile-options" onClick={() => setProfileMenuOpen((open) => !open)}><span className="dashboard-profile-avatar"><AccountIcon name="profile" /></span><span className="dashboard-user-summary"><strong>{user.fullName || user.username || user.email?.split('@')[0] || 'User'}</strong>{(isStudent ? studentProfileLabel : roleLabel) && <span>{isStudent ? studentProfileLabel : roleLabel}</span>}</span><span className="profile-menu-chevron" aria-hidden="true" /></button>{profileMenuOpen && <div className="dashboard-profile-dropdown" id="dashboard-profile-options" aria-label="Profile options"><button type="button" onClick={() => { setProfileMenuOpen(false); setPage('profile'); }}><AccountIcon name="profile" />View Profile</button>{['normalStudent', 'advisingStudent'].includes(user.role) && <button type="button" onClick={() => { setProfileMenuOpen(false); setPage('wallet'); }}><NavigationIcon name="wallet" />Wallet</button>}<button type="button" onClick={() => { setProfileMenuOpen(false); handleLogout(); }}><AccountIcon name="logout" />Sign Out</button></div>}</div></div></header><div className="workspace-frame"><Suspense fallback={<div className="page-loading-state" role="status" aria-live="polite">Loading page…</div>}>{workspace}</Suspense></div></main>
    </div>
  );
};

function App() {
  return <Router><ConfirmationProvider><Routes><Route path="/" element={<Login />} /><Route path="/forgot-password" element={<ForgotPassword />} /><Route path="/reset-password" element={<ResetPassword />} /><Route path="/dashboard" element={<Dashboard />} /></Routes></ConfirmationProvider></Router>;
}

export default App;
