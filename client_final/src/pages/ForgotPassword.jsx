import React, { useState } from 'react';
import api from '../services/api.js';
import { Link, useNavigate } from 'react-router-dom';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleForgot = async (event) => {
    event.preventDefault(); setError(''); setLoading(true);
    const normalizedEmail = email.trim().toLowerCase();
    try {
      await api.post('/forgot-password', { email: normalizedEmail });
      navigate('/reset-password', { state: { email: normalizedEmail } });
    } catch (requestError) { setError(requestError.response?.data?.message || 'Unable to send a reset code.'); }
    finally { setLoading(false); }
  };

  return <main className="password-reset-page"><section className="password-reset-card">
    <span className="admin-eyebrow">GUC PORTAL</span><h1>Reset your password</h1><p className="password-reset-intro">Enter the email address used to sign in. We’ll send a one-time code to that inbox.</p>
    <form className="password-reset-form" onSubmit={handleForgot}>
      <label className="admin-field">Email address<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required /></label>
      <button className="admin-primary" disabled={loading}>{loading ? 'Sending code…' : 'Send one-time code'}</button>
    </form>
    {error && <div className="admin-message" role="alert">{error}</div>}
    <Link className="password-reset-back" to="/">Back to sign in</Link>
  </section></main>;
}
