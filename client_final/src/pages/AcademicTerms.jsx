import React, { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../services/api.js';

export default function AcademicTerms() {
  const [terms, setTerms] = useState([]);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({
    name: '',
    academicYear: '',
    season: 'Winter',
    termStart: '',
    termEnd: '',
    teachingStart: '',
    teachingEnd: '',
    advisingDeadline: '',
    wholeScheduleSwapDeadline: '',
  });

  const load = useCallback(async () => {
    try {
      const response = await adminApi.get('/terms');
      setTerms(response.data.terms);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load academic terms.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await adminApi.post('/terms', form);
      setMessage('Academic term created.');
      setForm({
        name: '', academicYear: '', season: 'Winter',
        termStart: '', termEnd: '', teachingStart: '', teachingEnd: '',
        advisingDeadline: '', wholeScheduleSwapDeadline: '',
      });
      await load();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to create the academic term.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await adminApi.patch(`/terms/${selected._id}`, form);
      setMessage('Academic term updated.');
      await load();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to update the academic term.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-offerings">
      {message && <div className="admin-message" role="status">{message}</div>}
      <div className="admin-columns">
        <form className="admin-card admin-form" onSubmit={selected ? handleUpdate : handleCreate}>
          <h3>{selected ? 'Edit' : 'Create'} Academic Term</h3>
          <div className="admin-form-grid">
            <label className="admin-field">Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Fall 2026" /></label>
            <label className="admin-field">Academic Year<input required value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} placeholder="2026-2027" /></label>
            <label className="admin-field">Season
              <select value={form.season} onChange={(e) => setForm({ ...form, season: e.target.value })}>
                <option value="Winter">Winter</option>
                <option value="Spring">Spring</option>
                <option value="Summer">Summer</option>
              </select>
            </label>
          </div>
          <div className="admin-form-grid">
            <label className="admin-field">Term Start<input required type="date" value={form.termStart} onChange={(e) => setForm({ ...form, termStart: e.target.value })} /></label>
            <label className="admin-field">Term End<input required type="date" value={form.termEnd} onChange={(e) => setForm({ ...form, termEnd: e.target.value })} /></label>
            <label className="admin-field">Teaching Start<input required type="date" value={form.teachingStart} onChange={(e) => setForm({ ...form, teachingStart: e.target.value })} /></label>
            <label className="admin-field">Teaching End<input required type="date" value={form.teachingEnd} onChange={(e) => setForm({ ...form, teachingEnd: e.target.value })} /></label>
            <label className="admin-field">Advising Deadline<input required type="date" value={form.advisingDeadline} onChange={(e) => setForm({ ...form, advisingDeadline: e.target.value })} /></label>
            <label className="admin-field">Swap Deadline<input required type="date" value={form.wholeScheduleSwapDeadline} onChange={(e) => setForm({ ...form, wholeScheduleSwapDeadline: e.target.value })} /></label>
          </div>
          <button className="admin-primary" disabled={busy}>{selected ? 'Save Changes' : 'Create Term'}</button>
          {selected && <button type="button" className="admin-secondary" onClick={() => { setSelected(null); setForm({ name: '', academicYear: '', season: 'Winter', termStart: '', termEnd: '', teachingStart: '', teachingEnd: '', advisingDeadline: '', wholeScheduleSwapDeadline: '' }); }}>Cancel</button>}
        </form>

        <div className="admin-card">
          <h3>Academic Terms</h3>
          <div className="admin-course-list">
            {terms.map((term) => (
              <button key={term._id} className={`admin-course-row ${selected?._id === term._id ? 'selected' : ''}`} onClick={() => {
                setSelected(term);
                setForm({
                  name: term.name,
                  academicYear: term.academicYear,
                  season: term.season,
                  termStart: term.termStart.split('T')[0],
                  termEnd: term.termEnd.split('T')[0],
                  teachingStart: term.teachingStart.split('T')[0],
                  teachingEnd: term.teachingEnd.split('T')[0],
                  advisingDeadline: term.advisingDeadline.split('T')[0],
                  wholeScheduleSwapDeadline: term.wholeScheduleSwapDeadline.split('T')[0],
                });
              }}>
                <span><strong>{term.name}</strong> · {term.academicYear} · {term.season}</span>
                <span>{term.termStart.split('T')[0]} to {term.termEnd.split('T')[0]}</span>
              </button>
            ))}
            {!terms.length && <p>No terms found.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
