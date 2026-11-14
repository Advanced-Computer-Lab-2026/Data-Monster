import React, { useEffect, useMemo, useState } from 'react';
import api, { studentsApi } from '../services/api.js';

const pendingStatus = (status) => ['open', 'pending', 'requiresaction'].includes(String(status || '').replace(/\s/g, '').toLowerCase());
const dateTime = (value) => value ? new Date(value).toLocaleString() : '';

function CalendarIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3M8 17h6"/></svg>;
}

function WalletIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H19a2 2 0 0 1 2 2v13H5a2 2 0 0 1-2-2V6.5Z"/><path d="M3 8h15a2 2 0 0 1 2 2v3h-5a2 2 0 0 1 0-5h5M16 11.5h.01"/></svg>;
}

function RequestsIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h8l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 12h6M9 16h6"/></svg>;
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

export default function StudentDashboard({ user, onNavigate }) {
  const [profile, setProfile] = useState(user || null);
  const [schedule, setSchedule] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loadError, setLoadError] = useState('');
  const role = user?.role;

  useEffect(() => {
    let active = true;
    const load = async () => {
      const results = await Promise.allSettled([
        api.get('/me'),
        api.get('/notifications'),
        studentsApi.get('/me/schedule'),
        studentsApi.get('/scheduling-requests/me'),
      ]);
      if (!active) return;
      const [profileResult, notificationsResult, scheduleResult, requestsResult] = results;
      if (profileResult.status === 'fulfilled') setProfile(profileResult.value.data.profile);
      if (notificationsResult.status === 'fulfilled') setNotifications(notificationsResult.value.data.notifications || []);
      if (scheduleResult.status === 'fulfilled') setSchedule(scheduleResult.value.data.schedule || null);
      if (requestsResult.status === 'fulfilled') setRequests(requestsResult.value.data.requests || []);
      if (results.every((result) => result.status === 'rejected')) setLoadError('Some dashboard information could not be loaded. Please refresh the page.');
    };
    load();
    return () => { active = false; };
  }, []);

  const deadlineItems = useMemo(() => {
    const term = schedule?.term;
    if (!term) return [];
    const candidates = [
      ...(role === 'advisingStudent' && term.advisingDeadline ? [{ id: 'advising-deadline', title: 'Advising deadline', message: `Submit your scheduling preferences for ${term.name || 'this term'} before the deadline.`, date: term.advisingDeadline, page: 'preferences' }] : []),
      ...(role === 'normalStudent' && term.wholeScheduleSwapDeadline ? [{ id: 'swap-deadline', title: 'Schedule swap deadline', message: `Submit a whole-schedule swap request for ${term.name || 'this term'} before the deadline.`, date: term.wholeScheduleSwapDeadline, page: 'schedule-swap' }] : []),
    ];
    return candidates.filter((item) => new Date(item.date).getTime() >= Date.now());
  }, [role, schedule]);

  const pendingItems = useMemo(() => requests.filter((request) => pendingStatus(request.status)).map((request) => ({
    id: `request-${request.id}`,
    title: request.typeLabel || 'Pending request',
    message: request.type === 'wholeScheduleSwap'
      ? `Your request to move from ${request.details?.currentGroup || 'your current group'} to ${request.details?.desiredGroups?.join(', ') || 'a new group'} is awaiting a response.`
      : request.type === 'slotChange'
        ? `${request.details?.courseCode || 'A course'} ${request.details?.componentType || ''} slot-change request is awaiting a response.`
        : 'This request is awaiting a response.',
    date: request.submittedAt,
    page: request.type === 'wholeScheduleSwap' && role === 'normalStudent' ? 'schedule-swap' : 'scheduling-requests',
    kind: 'pending',
  })), [requests, role]);

  const activityItems = useMemo(() => [
    ...notifications.map((item) => ({ ...item, id: item._id, date: item.createdAt, page: notificationDestination(item, role), kind: item.isRead ? 'read' : 'unread' })),
    ...pendingItems,
    ...deadlineItems.map((item) => ({ ...item, kind: 'deadline' })),
  ].sort((left, right) => {
    const priority = { unread: 0, deadline: 1, pending: 2, read: 3 };
    return (priority[left.kind] ?? 4) - (priority[right.kind] ?? 4) || new Date(right.date || 0) - new Date(left.date || 0);
  }).slice(0, 6), [notifications, pendingItems, deadlineItems]);

  const openActivity = async (item) => {
    if (item._id && !item.isRead) {
      try {
        const { data } = await api.patch(`/notifications/${item._id}/read`);
        setNotifications((current) => current.map((notification) => notification._id === item._id ? data.notification : notification));
      } catch { /* Navigation remains useful if marking read fails. */ }
    }
    onNavigate(item.page || 'notifications');
  };

  const advisingStudent = role === 'advisingStudent';
  const quickLinks = [
    { label: 'My Schedule', detail: 'See your weekly timetable and class locations.', page: 'schedules', icon: <CalendarIcon />, tone: 'blue' },
    advisingStudent
      ? { label: 'My Wallet', detail: 'Review your balance and payment activity.', page: 'wallet', icon: <WalletIcon />, tone: 'cyan' }
      : { label: 'My Requests', detail: 'Check your schedule swap requests and updates.', page: 'scheduling-requests', icon: <RequestsIcon />, tone: 'cyan' },
  ];

  return <section className="student-dashboard">
    <header className="student-dashboard-welcome"><div><span className="admin-eyebrow">STUDENT DASHBOARD</span><h1>Welcome back, {profile?.fullName || user?.fullName || 'Student'}</h1></div><span className="student-dashboard-term-chip">{schedule?.term?.name || 'Current academic term'}</span></header>
    {loadError && <div className="admin-message" role="status">{loadError}</div>}

    <section className="student-profile-card" aria-labelledby="student-profile-heading">
      <div className="student-profile-heading"><div><span className="admin-eyebrow">YOUR INFORMATION</span><h2 id="student-profile-heading">Student profile</h2></div><span className={`student-profile-standing${profile?.academicStanding === 'Probation' ? ' on-probation' : ''}`}>{profile?.academicStanding || 'Academic standing unavailable'}</span></div>
      <div className="student-profile-grid">
        <div className="student-profile-name"><span>Student</span><strong>{profile?.fullName || 'Loading…'}</strong><small>{profile?.email || ''}</small></div>
        <div><span>Student ID</span><strong>{profile?.studentId || 'Not available'}</strong></div>
        <div><span>Faculty / Major</span><strong>{[profile?.faculty, profile?.major].filter(Boolean).join(' / ') || 'Not available'}</strong></div>
        <div><span>Current semester</span><strong>{profile?.currentSemester ? `Semester ${profile.currentSemester}` : 'Not available'}</strong></div>
        <div><span>Academic term</span><strong>{schedule?.term?.name || 'Not available'}</strong></div>
        {profile?.studyGroup && <div><span>Study group</span><strong>{profile.studyGroup}</strong></div>}
        {profile?.gpa !== undefined && profile?.gpa !== null && <div><span>GPA</span><strong>{Number(profile.gpa).toFixed(2)}</strong></div>}
        {profile?.assignedAdvisor?.fullName && <div><span>Assigned advisor</span><strong>{profile.assignedAdvisor.fullName}</strong></div>}
      </div>
    </section>

    <section className="student-quick-section" aria-labelledby="student-quick-heading"><div className="student-dashboard-section-heading"><div><span className="admin-eyebrow">QUICK ACCESS</span><h2 id="student-quick-heading">Your shortcuts</h2></div></div>
      <div className="student-quick-grid">{quickLinks.map((item) => <button type="button" className={`student-quick-card tone-${item.tone}`} key={item.page} onClick={() => onNavigate(item.page)}><span className="student-quick-icon">{item.icon}</span><span className="student-quick-copy"><strong>{item.label}</strong><small>{item.detail}</small></span><span className="student-quick-arrow" aria-hidden="true">→</span></button>)}</div>
    </section>

    <section className="student-activity-card" aria-labelledby="student-activity-heading"><div className="student-dashboard-section-heading"><div><span className="admin-eyebrow">UPDATES</span><h2 id="student-activity-heading">Notifications &amp; activities</h2></div><button type="button" className="student-view-all" onClick={() => onNavigate('notifications')}>View all notifications <span aria-hidden="true">→</span></button></div>
      {activityItems.length ? <div className="student-activity-list">{activityItems.map((item) => <button type="button" className={`student-activity-item activity-${item.kind}`} key={`${item.kind}-${item.id}`} onClick={() => openActivity(item)}><span className="student-activity-indicator" aria-hidden="true"/><span className="student-activity-copy"><strong>{item.title}</strong><small>{item.message}</small><time>{dateTime(item.date)}</time></span><span className="student-activity-arrow" aria-hidden="true">→</span></button>)}</div> : <div className="student-activity-empty"><span className="student-activity-empty-icon" aria-hidden="true">✓</span><strong>You’re all caught up</strong><p>No unread notifications, pending requests, or upcoming deadlines.</p></div>}
    </section>
  </section>;
}
