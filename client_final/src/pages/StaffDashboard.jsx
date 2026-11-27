import React, { useEffect, useState } from 'react';
import api from '../services/api.js';
import ShowMoreList from '../components/ShowMoreList.jsx';

const rolePages = {
  advisor: [
    ['advisor-students', 'My advising students', 'Review assigned students and their advising needs.', 'students'],
    ['schedules', 'Schedule management', 'Review and prepare student schedules.', 'schedules'],
    ['slot-change-requests', 'Slot change requests', 'Review schedule change requests from students.', 'requests'],
    ['transcript', 'Academic transcripts', 'Review an advising student’s academic history.', 'transcript'],
  ],
  coordinator: [
    ['students', 'Student directory', 'Find student records and manage assignments.', 'students'],
    ['workflows', 'Workflow dashboard', 'Review items waiting for coordinator action.', 'workflows'],
    ['schedules', 'Schedule management', 'Manage standard schedules and student assignments.', 'schedules'],
    ['advisors', 'Advisor management', 'Manage advisor access and assignment coverage.', 'advisors'],
    ['schedule-history', 'Schedule history', 'Review previous schedule changes.', 'history'],
    ['extra-hours-financial', 'Extra-hours finances', 'Review financial records and related requests.', 'wallet'],
  ],
  administrator: [
    ['academic-setup', 'Academic setup', 'Maintain the course catalogue and academic terms.', 'workflows'],
    ['students', 'Student directory', 'Review student records and account status.', 'students'],
    ['schedules', 'Schedule management', 'Review schedule records and course registrations.', 'schedules'],
    ['schedule-history', 'Schedule history', 'Review previous schedule changes.', 'history'],
    ['extra-hours-financial', 'Extra-hours finances', 'Review financial records and related requests.', 'wallet'],
  ],
};

function StaffIcon({ name }) {
  const shared = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
  const drawings = {
    students: <><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5"/></>,
    schedules: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3M14 14h2"/></>,
    requests: <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/></>,
    transcript: <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/><path d="M4 6v15"/></>,
    workflows: <><rect x="3" y="3" width="7" height="6" rx="1"/><rect x="14" y="15" width="7" height="6" rx="1"/><rect x="3" y="15" width="7" height="6" rx="1"/><path d="M10 6h3a2 2 0 0 1 2 2v7M10 18h4"/></>,
    advisors: <><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M17 8h4M19 6v4M17 15a5 5 0 0 1 4 5"/></>,
    history: <><path d="M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 14h3M8 17h6"/></>,
    wallet: <><rect x="3" y="6" width="18" height="15" rx="2"/><path d="M3 9h18M16 15h2"/></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" {...shared}>{drawings[name]}</svg>;
}

export default function StaffDashboard({ user, onNavigate }) {
  const [profile, setProfile] = useState(user);
  const [notifications, setNotifications] = useState([]);
  const [message, setMessage] = useState('');
  const role = user?.role;
  const shortcuts = rolePages[role] || [];

  useEffect(() => {
    let active = true;
    Promise.allSettled([api.get('/me'), api.get('/notifications')]).then(([profileResult, notificationResult]) => {
      if (!active) return;
      if (profileResult.status === 'fulfilled') setProfile(profileResult.value.data.profile);
      if (notificationResult.status === 'fulfilled') setNotifications(notificationResult.value.data.notifications || []);
      if (profileResult.status === 'rejected' && notificationResult.status === 'rejected') {
        setMessage('Dashboard information could not be loaded. You can still use the navigation.');
      }
    });
    return () => { active = false; };
  }, []);

  const markReadAndOpen = async (item) => {
    if (item._id && !item.isRead) {
      try {
        const { data } = await api.patch(`/notifications/${item._id}/read`);
        setNotifications((current) => current.map((entry) => entry._id === item._id ? data.notification : entry));
      } catch { /* Keep navigation available when marking a notification read fails. */ }
    }
    onNavigate('notifications');
  };

  const roleLabel = role?.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase()) || 'Staff';
  const unread = notifications.filter((item) => !item.isRead).length;

  return <section className={`staff-dashboard${role === 'administrator' ? ' role-administrator' : ''}${role === 'advisor' ? ' role-advisor' : ''}`}>
    <header className="staff-dashboard-header">
      <div><span className="admin-eyebrow">GUC PORTAL · {roleLabel.toUpperCase()}</span><h1>Welcome back, {profile?.fullName || user?.fullName || 'there'}</h1></div>
    </header>
    {message && <div className="admin-message" role="status">{message}</div>}

    <section className="staff-dashboard-shortcuts" aria-labelledby="staff-shortcuts-heading">
      <div className="staff-section-heading"><div><span className="admin-eyebrow">WORKSPACE</span><h2 id="staff-shortcuts-heading">Your tools</h2></div></div>
      <div className="staff-shortcut-grid">{shortcuts.map(([page, title, description, icon]) => <button type="button" className="staff-shortcut-card" key={page} onClick={() => onNavigate(page)}><span className="staff-shortcut-icon"><StaffIcon name={icon} /></span><span className="staff-shortcut-copy"><strong>{title}</strong><small>{description}</small></span><span className="staff-shortcut-arrow" aria-hidden="true">→</span></button>)}</div>
    </section>

    <section className="staff-notifications-card" aria-labelledby="staff-notifications-heading">
      <div className="staff-section-heading"><div><span className="admin-eyebrow">UPDATES</span><h2 id="staff-notifications-heading">Notifications</h2></div><span className="staff-notification-count">{unread} unread</span></div>
      {notifications.length ? <ShowMoreList items={notifications} className="staff-notification-list" label="notifications" renderItem={(item) => <button type="button" className={`staff-notification-item${item.isRead ? ' is-read' : ''}`} key={item._id} onClick={() => markReadAndOpen(item)}><span className="staff-notification-indicator" aria-hidden="true"/><span className="staff-notification-copy"><strong>{item.title}</strong><small>{item.message}</small></span><time>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ''}</time><span className="staff-shortcut-arrow" aria-hidden="true">→</span></button>} /> : <div className="staff-notifications-empty"><strong>You’re all caught up</strong><span>New staff updates will appear here.</span></div>}
      <button type="button" className="staff-view-notifications" onClick={() => onNavigate('notifications')}>View all notifications <span aria-hidden="true">→</span></button>
    </section>
  </section>;
}
