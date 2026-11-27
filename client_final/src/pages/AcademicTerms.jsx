import React, { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../services/api.js';
import useDialogFocus from '../hooks/useDialogFocus.js';
import ShowMoreList from '../components/ShowMoreList.jsx';

export default function AcademicTerms() {
  const [terms, setTerms] = useState([]);
  const [selected, setSelected] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const formPanelRef = useDialogFocus(formOpen, () => { setFormOpen(false); setSelected(null); });
  const detailsPanelRef = useDialogFocus(detailsOpen, () => setDetailsOpen(false));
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
      setFormOpen(false);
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
      setFormOpen(false);
      setSelected(null);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to update the academic term.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-offerings academic-terms-page">
      {message && <div className="admin-message" role="status">{message}</div>}
      {formOpen && <div className="filter-menu-overlay academic-setup-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setFormOpen(false); setSelected(null); } }}><aside ref={formPanelRef} tabIndex={-1} className="filter-menu-panel academic-setup-drawer" role="dialog" aria-modal="true" aria-labelledby="academic-term-form-title"><header className="filter-menu-header"><div><span className="admin-eyebrow">ACADEMIC TERMS</span><h2 id="academic-term-form-title">{selected ? 'Edit academic term' : 'Create academic term'}</h2><p>Set the term, teaching and advising dates.</p></div><button type="button" className="filter-menu-close" aria-label="Close academic term panel" onClick={() => { setFormOpen(false); setSelected(null); }}>×</button></header><div className="academic-setup-drawer-content">
        <form className="admin-form" onSubmit={selected ? handleUpdate : handleCreate}>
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
          {selected && <button type="button" className="admin-secondary" onClick={() => { setSelected(null); setFormOpen(false); setForm({ name: '', academicYear: '', season: 'Winter', termStart: '', termEnd: '', teachingStart: '', teachingEnd: '', advisingDeadline: '', wholeScheduleSwapDeadline: '' }); }}>Cancel</button>}
        </form></div></aside></div>}

        <div className="admin-card academic-terms-list-card">
          <div className="admin-card-title academic-setup-card-heading"><div><h3>Academic Terms</h3><p>{terms.length} terms</p></div><button type="button" className="admin-primary" onClick={() => { setSelected(null); setForm({ name: '', academicYear: '', season: 'Winter', termStart: '', termEnd: '', teachingStart: '', teachingEnd: '', advisingDeadline: '', wholeScheduleSwapDeadline: '' }); setFormOpen(true); }}>Create academic term</button></div>
          <ShowMoreList items={terms} className="admin-course-list" label="terms" renderItem={(term) => <article className="academic-term-record" key={term._id}>
              <button type="button" className="admin-course-row academic-term-select-row" onClick={() => { setSelected(term); setDetailsOpen(true); }}>
                <span><strong>{term.name}</strong> · {term.academicYear} · {term.season}</span>
                <span>{term.termStart.split('T')[0]} to {term.termEnd.split('T')[0]}</span>
              </button>
              <button type="button" className="admin-secondary academic-term-edit-button" onClick={() => { setSelected(term); setForm({ name: term.name, academicYear: term.academicYear, season: term.season, termStart: term.termStart.split('T')[0], termEnd: term.termEnd.split('T')[0], teachingStart: term.teachingStart.split('T')[0], teachingEnd: term.teachingEnd.split('T')[0], advisingDeadline: term.advisingDeadline.split('T')[0], wholeScheduleSwapDeadline: term.wholeScheduleSwapDeadline.split('T')[0] }); setDetailsOpen(false); setFormOpen(true); }}>Edit</button>
            </article>} />
          {!terms.length && <p>No terms found.</p>}
        </div>
        {detailsOpen && selected && <div className="filter-menu-overlay academic-setup-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsOpen(false); }}><aside ref={detailsPanelRef} tabIndex={-1} className="filter-menu-panel academic-setup-drawer academic-term-details-drawer" role="dialog" aria-modal="true" aria-labelledby="academic-term-details-title"><header className="filter-menu-header"><div><span className="admin-eyebrow">ACADEMIC TERM DETAILS</span><h2 id="academic-term-details-title">{selected.name}</h2><p>{selected.academicYear} · {selected.season}</p></div><button type="button" className="filter-menu-close" aria-label="Close academic term details" onClick={() => setDetailsOpen(false)}>×</button></header><div className="academic-setup-drawer-content"><dl className="academic-term-details-grid">{[['Term start', selected.termStart], ['Term end', selected.termEnd], ['Teaching start', selected.teachingStart], ['Teaching end', selected.teachingEnd], ['Advising deadline', selected.advisingDeadline], ['Swap deadline', selected.wholeScheduleSwapDeadline]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{new Date(value).toLocaleDateString()}</dd></div>)}</dl><button type="button" className="admin-primary" onClick={() => { setForm({ name: selected.name, academicYear: selected.academicYear, season: selected.season, termStart: selected.termStart.split('T')[0], termEnd: selected.termEnd.split('T')[0], teachingStart: selected.teachingStart.split('T')[0], teachingEnd: selected.teachingEnd.split('T')[0], advisingDeadline: selected.advisingDeadline.split('T')[0], wholeScheduleSwapDeadline: selected.wholeScheduleSwapDeadline.split('T')[0] }); setDetailsOpen(false); setFormOpen(true); }}>Edit academic term</button></div></aside></div>}
    </div>
  );
}
