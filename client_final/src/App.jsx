import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Login from './pages/Login.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import api from './services/api.js';

const Dashboard = () => {
  const user = JSON.parse(localStorage.getItem('user'));
  const roleLabel = user?.role
    ? user.role.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase())
    : 'User';

  const handleLogout = async () => {
    try {
      await api.post('/logout');
      localStorage.removeItem('user');
      localStorage.removeItem('authToken');
      window.location.href = '/';
    } catch (err) {
      alert('Logout failed');
    }
  };

  if (!user) return <div style={{ textAlign: 'center', marginTop: '50px', color: 'white' }}>Please login first.</div>;

  return (
    <div className="dashboard-layout">
      <div className="sidebar">
        <div className="sidebar-logo">GUC PORTAL</div>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ padding: '12px', background: 'rgba(255,255,255,0.1)', borderRadius: '8px', color: 'white', fontSize: '14px', fontWeight: '600' }}>Dashboard</div>
          <div style={{ padding: '12px', color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer' }}>Schedules</div>
          <div style={{ padding: '12px', color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer' }}>Settings</div>
        </nav>
        <div style={{ marginTop: 'auto' }}>
          <button onClick={handleLogout} className="btn-logout">Sign Out</button>
        </div>
      </div>
      <div className="main-content">
        <div className="glass-card">
          <h1 style={{ color: 'var(--text-bright)', marginBottom: '10px', fontSize: '32px' }}>Welcome back, {user.fullName || user.email.split('@')[0]}!</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '16px', marginBottom: '30px' }}>
            Your academic schedule and advising records are now synchronized.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '16px', border: '1px solid var(--glass-border)' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase' }}>Role</div>
              <div style={{ color: 'var(--success-glow)', fontSize: '18px', fontWeight: '700' }}>{roleLabel}</div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '16px', border: '1px solid var(--glass-border)' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase' }}>Portal Version</div>
              <div style={{ color: 'var(--text-bright)', fontSize: '18px', fontWeight: '700' }}>v1.0.0-Stable</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/dashboard" element={<Dashboard />} />
      </Routes>
    </Router>
  );
}

export default App;
