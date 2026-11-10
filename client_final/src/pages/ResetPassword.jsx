import React, { useState } from 'react';
import api from '../services/api.js';
import { Link, useLocation, useNavigate } from 'react-router-dom';

export default function ResetPassword() {
  const location = useLocation();
  const [formData, setFormData] = useState({ email: location.state?.email || '', otp: '', newPassword: '' });
  const [message, setMessage] = useState(location.state?.email ? `Enter the code sent to ${location.state.email}.` : '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleReset = async (event) => {
    event.preventDefault(); setMessage(''); setError(''); setLoading(true);
    try {
      const { data } = await api.post('/reset-password', formData);
      setMessage(data.message);
      window.setTimeout(() => navigate('/'), 1400);
    } catch (requestError) { setError(requestError.response?.data?.message || 'Unable to reset the password.'); }
    finally { setLoading(false); }
  };

  return <main className="password-reset-page"><section className="password-reset-card">
    <span className="admin-eyebrow">GUC PORTAL</span><h1>Enter your one-time code</h1><p className="password-reset-intro">The code is valid for 10 minutes and can only be used once.</p>
    {message && <div className="admin-message" role="status">{message}</div>}
    <form className="password-reset-form" onSubmit={handleReset}>
      <label className="admin-field">Email address<input type="email" autoComplete="username" value={formData.email} onChange={(event) => setFormData({ ...formData, email: event.target.value })} required /></label>
      <label className="admin-field">Six-digit code<input inputMode="numeric" autoComplete="one-time-code" maxLength="6" pattern="[0-9]{6}" value={formData.otp} onChange={(event) => setFormData({ ...formData, otp: event.target.value.replace(/\D/g, '').slice(0, 6) })} required /></label>
      <label className="admin-field">New password<input type="password" autoComplete="new-password" minLength="8" value={formData.newPassword} onChange={(event) => setFormData({ ...formData, newPassword: event.target.value })} required /></label>
      <button className="admin-primary" disabled={loading || formData.otp.length !== 6}>{loading ? 'Updating password…' : 'Reset password'}</button>
    </form>
    {error && <div className="admin-message" role="alert">{error}</div>}
    <Link className="password-reset-back" to="/forgot-password">Request another code</Link>
  </section></main>;
}
