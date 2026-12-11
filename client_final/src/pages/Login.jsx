import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';

function EyeIcon({ visible }) {
  return visible ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 3l18 18M10.6 10.7a2 2 0 002.7 2.7M9.9 5.2A10.8 10.8 0 0112 5c5.1 0 8.5 4.4 9.5 6-.4.7-1.5 2.2-3.2 3.6M6.2 6.3C3.9 7.6 2.6 9.5 2.5 11c1 1.6 4.4 6 9.5 6 1 0 1.9-.2 2.7-.5" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
      <circle cx="12" cy="12" r="2.5" />
    </svg>
  );
}

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await api.post('/login', {
        email: email.trim().toLowerCase(),
        password,
      });
      sessionStorage.setItem('user', JSON.stringify(response.data.user));
      sessionStorage.setItem('authToken', response.data.token);
      navigate('/dashboard');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to sign in. Check your details and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page">
      <div className="login-page-inner">
        <header className="login-brand" aria-label="German University in Cairo">
          <span className="login-brand-mark" aria-hidden="true">GUC</span>
          <span className="login-brand-copy">
            <strong>German University in Cairo</strong>
            <span>University scheduling system</span>
          </span>
        </header>

        <section className="login-panel" aria-labelledby="login-title">
          <div className="login-panel-accent" aria-hidden="true" />
          <div className="login-heading">
            <p className="login-eyebrow">GUC ACCOUNT</p>
            <h1 id="login-title">Sign in</h1>
            <p>Use your university account to continue.</p>
          </div>

          <form className="login-form" onSubmit={handleLogin}>
            <label className="login-field" htmlFor="login-email">
              <span>Email address</span>
              <input
                id="login-email"
                type="email"
                name="email"
                autoComplete="username"
                inputMode="email"
                autoCapitalize="none"
                spellCheck="false"
                placeholder="name@student.guc.edu.eg"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>

            <label className="login-field" htmlFor="login-password">
              <span>Password</span>
              <span className="login-password-control">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <button
                  className="login-password-toggle"
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </span>
            </label>

            <div className="login-form-meta">
              <Link to="/forgot-password">Forgot password?</Link>
            </div>

            {error && <div className="login-error" role="alert">{error}</div>}

            <button className="login-submit" type="submit" disabled={loading}>
              {loading ? <><span className="login-spinner" aria-hidden="true" />Signing in…</> : 'Continue'}
            </button>
          </form>

        </section>

        <footer className="login-footer">
          <span>German University in Cairo</span>
          <span>Student and staff access</span>
        </footer>
      </div>
    </main>
  );
}
