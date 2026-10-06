import React, { useEffect, useState } from 'react';
import { coordinatorApi } from '../services/api.js';

const emailPattern = /^[^\s@]+@guc\.edu\.eg$/i;

export default function AdvisorManagement() {
  const [email, setEmail] = useState('');
  const [advisor, setAdvisor] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [message, setMessage] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!emailPattern.test(normalizedEmail)) {
      return undefined;
    }

    let cancelled = false;

    const timer = setTimeout(async () => {
      setLookingUp(true);

      try {
        const response = await coordinatorApi.get(
          '/advisors/lookup',
          { params: { email: normalizedEmail } }
        );

        if (!cancelled) {
          setAdvisor(response.data.advisor);
        }
      } catch (error) {
        if (!cancelled) {
          setLookupError(
            error.response?.data?.message ||
              'Unable to verify this advisor email.'
          );
        }
      } finally {
        if (!cancelled) {
          setLookingUp(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email]);

  const addAdvisor = async (event) => {
    event.preventDefault();

    if (!advisor || advisor.isInAdvisingSystem) {
      return;
    }

    setAdding(true);
    setMessage('');

    try {
      const response = await coordinatorApi.post('/advisors', {
        email: advisor.email
      });

      setAdvisor(response.data.advisor);
      setMessage(
        `${response.data.advisor.fullName} was added to the advising system.`
      );
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to add this advisor.'
      );
    } finally {
      setAdding(false);
    }
  };

  return (
    <section className="advisor-workspace">
      <header className="directory-heading">
        <div>
          <span className="admin-eyebrow">COORDINATOR TOOLS</span>
          <h2>Advisor management</h2>
          <p>
            Verify an existing advisor account with their GUC email, then add
            them to the advising system.
          </p>
        </div>
      </header>

      <form className="admin-card advisor-form" onSubmit={addAdvisor}>
        <label className="admin-field">
          Advisor GUC email
          <input
            type="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setAdvisor(null);
              setLookupError('');
              setMessage('');
            }}
            placeholder="name@guc.edu.eg"
            autoComplete="email"
          />
        </label>

        <p className="advisor-hint">
          Only an active advisor account ending in{' '}
          <strong>@guc.edu.eg</strong> can be added.
        </p>

        {lookingUp && (
          <p className="advisor-status" role="status">
            Checking advisor account…
          </p>
        )}

        {lookupError && (
          <p className="advisor-error" role="status">
            {lookupError}
          </p>
        )}

        {advisor && (
          <div className="advisor-match" role="status">
            <span className="advisor-avatar">
              {advisor.fullName
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0])
                .join('')
                .toUpperCase()}
            </span>

            <div>
              <strong>{advisor.fullName}</strong>
              <span>{advisor.email}</span>
            </div>

            <span
              className={`admin-tag ${
                advisor.isInAdvisingSystem ? 'published' : ''
              }`}
            >
              {advisor.isInAdvisingSystem
                ? 'Already added'
                : 'Verified advisor'}
            </span>
          </div>
        )}

        {message && (
          <div className="admin-message" role="status">
            {message}
          </div>
        )}

        <button
          className="admin-primary"
          type="submit"
          disabled={!advisor || advisor.isInAdvisingSystem || adding}
        >
          {adding
            ? 'Adding advisor…'
            : advisor?.isInAdvisingSystem
              ? 'Advisor already added'
              : 'Add advisor'}
        </button>
      </form>
    </section>
  );
}