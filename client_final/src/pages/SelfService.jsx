import React, { useEffect, useState } from 'react';
import api from '../services/api.js';

const roleName = (role = '') => role.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());

export function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/me').then(({ data }) => setProfile(data.profile))
      .catch((requestError) => setError(requestError.response?.data?.message || 'Unable to load profile.'));
  }, []);

  if (error || !profile) return <section className="self-service self-service-profile">
    <span className="admin-eyebrow">STUDENT PORTAL</span><h2>My profile</h2>
    <div className="profile-content-card">{error ? <p role="alert">{error}</p> : <p>Loading profile…</p>}</div>
  </section>;
  const fields = [['GUC email', profile.email]];
  if (['normalStudent', 'advisingStudent'].includes(profile.role)) fields.push(
    ['Student ID', profile.studentId], ['Student type', profile.studentType], ['Faculty', profile.faculty],
    ['Major', profile.major], ['Current semester', profile.currentSemester], ['Study group', profile.studyGroup],
    ['GPA', profile.gpa === undefined || profile.gpa === null ? null : Number(profile.gpa).toFixed(2)],
    ['Academic standing', profile.academicStanding],
    ['Assigned advisor', profile.assignedAdvisor ? `${profile.assignedAdvisor.fullName} (${profile.assignedAdvisor.email})` : 'Not assigned'],
    ['Schedule status', profile.scheduleStatus]
  );
  const initials = (profile.fullName || 'User').trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  return <section className="self-service self-service-profile">
    <span className="admin-eyebrow">STUDENT PORTAL</span><h2>My profile</h2>
    <div className="profile-content-card">
      <div className="profile-identity-card"><span className="profile-identity-avatar" aria-hidden="true">{initials}</span><div><strong>{profile.fullName}</strong><span>Account profile</span></div><span className="profile-identity-role">{roleName(profile.role)}</span></div>
      <div className="self-service-profile-details"><h3>Account details</h3><dl className="self-service-grid">{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Not available'}</dd></div>)}</dl></div>
    </div>
  </section>;
}

export function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/notifications').then(({ data }) => setNotifications(data.notifications))
      .catch((requestError) => setError(requestError.response?.data?.message || 'Unable to load notifications.'));
  }, []);
  const markRead = async (id) => {
    try {
      const { data } = await api.patch(`/notifications/${id}/read`);
      setNotifications((current) => current.map((item) => item._id === id ? data.notification : item));
      window.dispatchEvent(new CustomEvent('portal:notification-read'));
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update notification.');
    }
  };
  return <section className="admin-card self-service self-service-notifications"><span className="admin-eyebrow">UPDATES</span><h2>Notifications</h2>
    {error && <p role="alert">{error}</p>}{!notifications.length && !error && <p>No notifications yet.</p>}
    <div className="notification-list">{notifications.map((item) => <article className={`notification-item ${item.isRead ? 'read' : ''}`} key={item._id}>
      <div><strong>{item.title}</strong><p>{item.message}</p><small>{new Date(item.createdAt).toLocaleString()}</small></div>
      {!item.isRead && <button className="admin-secondary" onClick={() => markRead(item._id)}>Mark as read</button>}
    </article>)}</div>
  </section>;
}

export function WalletPage() {
  const [wallet, setWallet] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/wallet').then(({ data }) => setWallet(data))
      .catch((requestError) => setError(requestError.response?.data?.message || 'Unable to load wallet.'));
  }, []);
  return <section className="self-service self-service-wallet"><span className="admin-eyebrow">STUDENT PORTAL</span><h2>Wallet</h2>
    {error && <div className="wallet-content-card"><p role="alert">{error}</p></div>}
    {!error && !wallet && <div className="wallet-content-card"><p>Loading wallet…</p></div>}
    {wallet && <div className="wallet-content-card"><div className="wallet-balance"><span>Current balance</span><strong>{wallet.balance.toFixed(2)} EGP</strong></div>
      <h3>Transaction history</h3>{!wallet.transactions.length ? <p>No wallet transactions yet.</p> : <div className="wallet-table-wrap">
        <table className="wallet-table"><thead><tr><th>Type</th><th>Amount</th><th>Date</th><th>Related</th><th>Resulting balance</th></tr></thead>
          <tbody>{wallet.transactions.map((item) => <tr key={item.id}>
            <td>{item.type === 'refund' ? 'Refund credit' : 'Payment debit'}</td>
            <td className={item.type === 'refund' ? 'wallet-transaction-credit' : 'wallet-transaction-debit'}>{item.type === 'refund' ? '+' : '−'}{item.amount.toFixed(2)} EGP</td>
            <td>{new Date(item.date).toLocaleString()}</td>
            <td>{item.relatedType === 'request' ? 'Request' : 'Payment'} {item.relatedId}{item.description ? ` · ${item.description}` : ''}</td>
            <td>{item.resultingBalance.toFixed(2)} EGP</td>
          </tr>)}</tbody>
        </table></div>}</div>}
  </section>;
}
