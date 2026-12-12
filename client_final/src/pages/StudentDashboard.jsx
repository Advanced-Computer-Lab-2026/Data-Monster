import React, { useEffect, useState } from 'react';
import api, { studentsApi } from '../services/api.js';
import { formatScheduleTime } from '../utils/scheduleCalendar.js';
import { getNotificationDueDate, getNotificationType, getUnreadNotificationCount, getUpcomingClasses, normalizeSemesterText, notificationNeedsAction, relativeTime, studyGroupLabel } from '../utils/studentDashboard.js';
import ShowMoreList from '../components/ShowMoreList.jsx';
import GpaBadge from '../components/GpaBadge.jsx';
import { useStudentGpa } from '../hooks/useGpa.js';
import { formatGpa } from '../utils/gpa.js';

const pendingStatus = (status) => ['open', 'pending', 'requiresaction'].includes(String(status || '').replace(/\s/g, '').toLowerCase());
const nameInitials = (name) => {
  const parts = String(name || 'Student').trim().split(/\s+/).filter(Boolean);
  return `${parts[0]?.[0] || 'S'}${parts.length > 1 ? parts[parts.length - 1][0] : ''}`.toUpperCase();
};

function CalendarIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3M8 17h6"/></svg>;
}

function MetricIcon({ kind }) {
  const paths = {
    gpa: <><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></>,
    semester: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    credits: <><path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v17H7.5A2.5 2.5 0 0 0 5 21.5z"/><path d="M5 5h12M9 9h7M9 13h7"/></>,
    requests: <><path d="M7 3h8l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 12h6M9 16h6"/></>,
    notifications: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[kind]}</svg>;
}

function NotificationTypeIcon({ kind }) {
  const icons = {
    request: <><path d="M7 3h8l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 12h6M9 16h6"/></>,
    schedule: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3"/></>,
    academic: <><path d="m2.5 9 9.5-5 9.5 5-9.5 5zM6 11v5c3.8 2.7 8.2 2.7 12 0v-5"/></>,
    service: <><path d="M4 5h16v14H4zM8 9h8M8 13h5M8 17h3"/></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{icons[kind] || icons.service}</svg>;
}

function StudentInfoIcon({ kind }) {
  const shapes = {
    id: <><rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6.5 16c.8-1.8 4.2-1.8 5 0M14 10h3M14 14h3"/></>,
    faculty: <><path d="m2.5 9 9.5-5 9.5 5-9.5 5zM6 11v5c3.8 2.7 8.2 2.7 12 0v-5M21.5 9v6"/></>,
    group: <><circle cx="9" cy="8" r="3"/><path d="M3.5 19c.5-3 2.3-4.5 5.5-4.5s5 1.5 5.5 4.5M16 5.5a3 3 0 0 1 0 5.8M17 14.5c2.2.6 3.4 2.1 3.7 4.5"/></>,
    advisor: <><circle cx="12" cy="8" r="3"/><path d="M5 20c.6-4 2.9-6 7-6s6.4 2 7 6M18 4v5M15.5 6.5h5"/></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{shapes[kind]}</svg>;
}

function notificationDestination(item, role) {
  const content = `${item.title || ''} ${item.message || ''}`.toLowerCase();
  if (/swap|schedule exchange/.test(content)) return role === 'normalStudent' ? 'schedule-swap' : 'scheduling-requests';
  if (/slot.?change/.test(content)) return role === 'advisingStudent' ? 'slot-changes' : 'scheduling-requests';
  if (/wallet|payment|refund|extra.?hours/.test(content)) return role === 'advisingStudent' ? 'wallet' : 'service-requests';
  if (/preference|advising deadline/.test(content)) return role === 'advisingStudent' ? 'preferences' : 'schedules';
  if (/schedule|timetable/.test(content)) return 'schedules';
  return 'notifications';
}

export default function StudentDashboard({ user, onNavigate, notifications = [], notificationsLoading = false, notificationError = '', onNotificationUpdated }) {
  const [profile, setProfile] = useState(user || null);
  const gpaReport = useStudentGpa('me');
  const [schedule, setSchedule] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [scheduleLoading, setScheduleLoading] = useState(true);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestError, setRequestError] = useState('');
  const role = user?.role;

  useEffect(() => {
    let active = true;
    const load = async () => {
      const results = await Promise.allSettled([
        api.get('/me'),
        studentsApi.get('/me/schedule'),
        studentsApi.get('/scheduling-requests/me'),
      ]);
      if (!active) return;
      const [profileResult, scheduleResult, requestsResult] = results;
      if (profileResult.status === 'fulfilled') setProfile(profileResult.value.data.profile);
      if (scheduleResult.status === 'fulfilled') setSchedule(scheduleResult.value.data.schedule || null);
      setScheduleLoading(false);
      if (requestsResult.status === 'fulfilled') setRequests(requestsResult.value.data.requests || []);
      const expectedMissingSchedule = scheduleResult.status === 'rejected' && scheduleResult.reason?.response?.status === 404;
      setRequestError(requestsResult.status === 'rejected' ? 'Your requests could not be loaded.' : '');
      setRequestsLoading(false);
      const profileFailed = profileResult.status === 'rejected';
      const dashboardDataFailed = requestsResult.status === 'rejected'
        && scheduleResult.status === 'rejected' && !expectedMissingSchedule;
      setLoadError(profileFailed
        ? 'Your profile information could not be refreshed. Some details may be out of date.'
        : dashboardDataFailed ? 'Dashboard information could not be loaded. Please refresh the page.' : '');
    };
    load();
    return () => { active = false; };
  }, []);

  const pendingRequestCount = requests.filter((request) => pendingStatus(request.status)).length;
  const recentNotifications = [...notifications]
    .sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0));
  const unreadNotificationCount = getUnreadNotificationCount(notifications);
  const notificationsNeedingAction = recentNotifications.filter((item) => notificationNeedsAction(item));
  const earlierNotifications = recentNotifications.filter((item) => !notificationNeedsAction(item));

  const studentName = profile?.fullName || user?.fullName || 'Student';
  const firstName = studentName.trim().split(/\s+/)[0] || 'Student';
  const upcomingClasses = getUpcomingClasses(schedule?.entries, undefined, Number.POSITIVE_INFINITY);
  const nextSchedule = upcomingClasses[0] || null;
  const nextClassSessionType = nextSchedule?.entry?.slot?.type
    ? `${nextSchedule.entry.slot.type.charAt(0).toUpperCase()}${nextSchedule.entry.slot.type.slice(1).toLowerCase()}`
    : '';
  const sameDayUpcomingCount = nextSchedule ? upcomingClasses.filter((item) => item.daysAhead === nextSchedule.daysAhead).length : 0;
  const classRelativeTime = (item) => item.daysAhead === 0 ? 'Today'
    : item.daysAhead === 1 ? 'Tomorrow'
      : `In ${item.daysAhead} days`;
  const studyGroup = studyGroupLabel(profile?.studyGroup);
  const metrics = [
    gpaReport.data && gpaReport.data.calculated !== null
      ? { label: 'Current GPA', value: formatGpa(gpaReport.data.calculated), helper: `Recorded ${formatGpa(profile?.gpa ?? gpaReport.data.stored)}`, badge: gpaReport.data.status, icon: 'gpa', tone: 'navy', primary: true, page: 'transcript' }
      : { label: 'Current GPA', value: profile?.gpa != null ? Number(profile.gpa).toFixed(2) : '—', icon: 'gpa', tone: 'navy', primary: true, page: 'transcript' },
    { label: 'Study semester', value: profile?.currentSemester ? `Semester ${profile.currentSemester}` : '—', icon: 'semester', tone: 'teal' },
    // TODO: the standard student schedule response does not include the student's allowed credit-hour maximum.
    { label: 'Registered credits', value: schedule ? `${Number(schedule.totalCreditHours || 0)} credits` : '—', helper: null, icon: 'credits', tone: 'blue', page: 'registered-courses' },
    { label: 'Schedule requests', value: requestsLoading ? '…' : requestError ? '—' : pendingRequestCount, icon: 'requests', tone: 'amber', page: 'scheduling-requests' },
  ];
  const studentDetails = [
    { label: 'Student ID', value: profile?.studentId || 'Not available', icon: 'id' },
    { label: 'Faculty / Major', value: [profile?.faculty, profile?.major].filter(Boolean).join(' / ') || 'Not available', icon: 'faculty' },
    { label: 'Study group', value: studyGroup, icon: 'group' },
    ...(profile?.assignedAdvisor?.fullName ? [{ label: 'Assigned advisor', value: profile.assignedAdvisor.fullName, icon: 'advisor' }] : []),
  ];

  return <section className="student-dashboard student-dashboard-redesign">
    <header className="student-dashboard-welcome student-dashboard-compact-welcome"><span className="student-welcome-monogram" aria-hidden="true">{nameInitials(studentName)}</span><div className="student-dashboard-intro"><span className="admin-eyebrow">STUDENT DASHBOARD</span><h1><span className="student-welcome-phrase">Hi</span>{' '}<span className="student-welcome-name">{firstName}</span></h1><div className="student-dashboard-status-line"><span className={`student-profile-standing${profile?.academicStanding === 'Probation' ? ' on-probation' : ''}`}>{profile?.academicStanding || 'Academic standing unavailable'}</span><span className="student-dashboard-status-divider" aria-hidden="true">·</span><span>{schedule?.term?.name || 'Current academic term'}</span></div></div></header>
    {loadError && <div className="admin-message" role="status">{loadError}</div>}

    <section className="student-dashboard-hero" aria-label="Next scheduled class">
      <span className="student-dashboard-hero-icon"><CalendarIcon /></span>
      <div className="student-dashboard-hero-content">
        <span className="student-dashboard-hero-eyebrow">{nextSchedule ? 'UP NEXT' : 'YOUR TIMETABLE'}</span>
        {scheduleLoading ? <><h2>Loading your schedule…</h2></> : nextSchedule ? <>
          <h2>{nextSchedule.entry.courseName || nextSchedule.entry.courseCode}</h2>
          <p className="student-dashboard-hero-meta"><strong>{nextSchedule.entry.courseCode}</strong>{nextClassSessionType && <> · {nextClassSessionType}</>}<span aria-hidden="true"> · </span>{nextSchedule.day} {formatScheduleTime(nextSchedule.entry.slot.startTime)}<span aria-hidden="true"> · </span>{classRelativeTime(nextSchedule)}</p>
          {nextSchedule.entry.slot.room && <span className="student-dashboard-hero-room">Room {nextSchedule.entry.slot.room}</span>}
          {sameDayUpcomingCount > 1 && <button type="button" className="student-dashboard-more-classes" onClick={() => onNavigate('schedules')}>+{sameDayUpcomingCount - 1} more classes that day <span aria-hidden="true">→</span></button>}
        </> : <>
          <h2>{schedule ? 'No classes on your timetable yet' : 'Your schedule is on its way'}</h2>
          <p>{schedule ? 'Check back after your courses have been assigned.' : 'Your published classes will appear here.'}</p>
        </>}
      </div>
      <button type="button" className="student-dashboard-hero-action" onClick={() => {
        if (nextSchedule?.entry?.slot) {
          const params = new URLSearchParams(window.location.search);
          params.set('scheduleClass', [nextSchedule.entry.courseCode, nextSchedule.entry.slot.day, nextSchedule.entry.slot.startTime].join('|'));
          window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.toString()}${window.location.hash}`);
        }
        onNavigate('schedules');
      }}>{nextSchedule ? 'View Class Details' : 'View Schedule'} <span aria-hidden="true">→</span></button>
    </section>

    <section className="student-dashboard-overview" aria-label="Academic overview">
      {metrics.map((metric) => {
        const className = `student-dashboard-metric tone-${metric.tone}${metric.primary ? ' is-primary' : ''}`;
        const content = <><span className="student-dashboard-metric-icon"><MetricIcon kind={metric.icon} /></span><span className="student-dashboard-metric-copy"><span>{metric.label}</span><strong>{metric.value}</strong>{metric.helper && <small>{metric.helper}</small>}{metric.badge && <GpaBadge className="gpa-metric-badge" status={metric.badge}>{metric.badge.label}{['probation', 'atRisk'].includes(metric.badge.key) ? ' · view targets →' : ''}</GpaBadge>}</span></>;
        return metric.page
          ? <button type="button" className={className} key={metric.label} onClick={() => onNavigate(metric.page)} aria-label={`${metric.label}: ${metric.value}${metric.helper ? `. ${metric.helper}` : ''}`}>{content}</button>
          : <div className={className} key={metric.label}>{content}</div>;
      })}
    </section>

    <section className="student-dashboard-profile student-dashboard-profile-summary" aria-label="Student information">
        <div className="student-dashboard-info-summary-heading"><h2>Student snapshot</h2></div>
        <div className="student-dashboard-info-grid">{studentDetails.map((detail) => <article className="student-dashboard-info-item" key={detail.label}><span className="student-dashboard-info-icon"><StudentInfoIcon kind={detail.icon} /></span><span className="student-dashboard-info-copy"><span>{detail.label}</span><strong>{detail.value}</strong></span></article>)}</div>
    </section>

    <section className="student-activity-card student-dashboard-notifications" aria-labelledby="student-activity-heading"><div className="student-dashboard-section-heading"><h2 id="student-activity-heading">Recent notifications{unreadNotificationCount > 0 && <span className="student-dashboard-unread-summary"> · {unreadNotificationCount} unread</span>}</h2><button type="button" className="student-view-all" onClick={() => onNavigate('notifications')}>View all <span aria-hidden="true">→</span></button></div>
        {notificationsLoading ? <p className="student-activity-loading" role="status">Loading notifications…</p> : <>
          {notificationError && <p className="student-activity-partial" role="status">Notifications could not be loaded. Refresh to try again.</p>}
          {recentNotifications.length ? <div className="student-dashboard-notification-groups">
            {notificationsNeedingAction.length > 0 && <section aria-labelledby="notifications-needs-action-heading"><h3 id="notifications-needs-action-heading" className="student-dashboard-notification-group-heading">Needs action</h3><ShowMoreList items={notificationsNeedingAction} className="student-activity-list" label="notifications" renderItem={(item) => renderNotification(item, onNotificationUpdated, onNavigate, role)} /></section>}
            {earlierNotifications.length > 0 && <section aria-labelledby="notifications-earlier-heading"><h3 id="notifications-earlier-heading" className="student-dashboard-notification-group-heading">Earlier</h3><ShowMoreList items={earlierNotifications} className="student-activity-list" label="notifications" renderItem={(item) => renderNotification(item, onNotificationUpdated, onNavigate, role)} /></section>}
          </div> : !notificationError && <div className="student-activity-empty"><strong>No notifications yet</strong><p>Important updates will show here.</p></div>}
        </>}
    </section>

    {requestError && <p className="student-activity-partial student-dashboard-data-note" role="status">{requestError}</p>}
  </section>;
}

function renderNotification(item, onNotificationUpdated, onNavigate, role) {
  const openActivity = async () => {
    if (item._id && !item.isRead) {
      try {
        const { data } = await api.patch(`/notifications/${item._id}/read`);
        onNotificationUpdated?.(data.notification);
        window.dispatchEvent(new CustomEvent('portal:notification-read'));
      } catch { /* Navigation remains useful if marking read fails. */ }
    }
    onNavigate(notificationDestination(item, role));
  };
  const type = getNotificationType(item);
  const dueDate = getNotificationDueDate(item);
  const fullDate = item.createdAt && Number.isFinite(new Date(item.createdAt).getTime()) ? new Date(item.createdAt).toLocaleString() : '';
  const needsAction = notificationNeedsAction(item);
  const actionLabel = needsAction ? (dueDate ? 'Review deadline' : 'Review request') : '';
  return <button type="button" className={`student-activity-item activity-${item.isRead ? 'read' : 'unread'} notification-type-${type.key}`} key={item._id} onClick={openActivity} aria-label={`${item.isRead ? '' : 'Unread. '}${type.label} notification: ${item.title}. ${item.message || ''} ${relativeTime(item.createdAt)}${actionLabel ? `. ${actionLabel}` : ''}`}>
    <span className="student-activity-indicator" aria-hidden="true"/>
    <span className="student-activity-copy"><span className="student-activity-title"><strong>{normalizeSemesterText(item.title)}</strong><small className={`student-activity-kind kind-${type.key}`}><NotificationTypeIcon kind={type.key}/>{type.label}</small></span><time dateTime={item.createdAt || undefined} title={fullDate || undefined}>{relativeTime(item.createdAt)}</time><small className="student-activity-message">{normalizeSemesterText(item.message)}</small>{dueDate && <small className="student-activity-due">Due {new Date(dueDate).toLocaleDateString()}</small>}</span>
    {actionLabel && <span className="student-activity-action-label">{actionLabel}<span aria-hidden="true">→</span></span>}
  </button>;
}
