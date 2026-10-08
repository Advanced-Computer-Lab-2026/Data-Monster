import React, { useCallback, useEffect, useState } from 'react';
import { preferencesApi } from '../services/api.js';

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const KIND_LABELS = {
  preferredDay: 'Preferred day',
  avoidedDay: 'Avoided day',
  preferredTime: 'Preferred time range',
  avoidedTime: 'Avoided time range',
  preferredGroup: 'Preferred group',
  dayOff: 'Desired day off'
};

export const describeItem = (item) => {
  switch (item.kind) {
    case 'preferredDay': case 'avoidedDay': case 'dayOff': return item.day;
    case 'preferredTime': case 'avoidedTime': return `${item.day ? `${item.day} ` : ''}${item.startTime}–${item.endTime}`;
    default: return item.group;
  }
};

const blank = (kind = 'preferredDay') => ({ kind, day: 'Sunday', startTime: '09:00', endTime: '12:00', group: '' });
const isDayKind = (k) => ['preferredDay', 'avoidedDay', 'dayOff'].includes(k);
const isTimeKind = (k) => ['preferredTime', 'avoidedTime'].includes(k);

// Req 57: advising students submit / update ranked scheduling preferences before the advising deadline.
export default function SchedulingPreferences() {
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState('');
  const [term, setTerm] = useState(null);
  const [items, setItems] = useState([]);
  const [note, setNote] = useState('');
  const [meta, setMeta] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    preferencesApi.get('/terms').then(({ data }) => {
      setTerms(data.terms);
      const open = data.terms.find((t) => t.isOpen) || data.terms[0];
      setTermId(open?.id || '');
    }).catch((error) => setMessage(error.response?.data?.message || 'Unable to load academic terms.'));
  }, []);

  const load = useCallback(async () => {
    if (!termId) return;
    try {
      const { data } = await preferencesApi.get('/me', { params: { termId } });
      setTerm(data.term);
      setItems((data.preferences?.items || []).map((i) => ({ ...blank(i.kind), ...i })));
      setNote(data.preferences?.note || '');
      setMeta(data.preferences ? { submittedAt: data.preferences.submittedAt, lastUpdatedAt: data.preferences.lastUpdatedAt } : null);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load your preferences.'); }
  }, [termId]);
  useEffect(() => { load(); }, [load]);

  const change = (index, patch) => setItems((cur) => cur.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const move = (index, delta) => setItems((cur) => {
    const target = index + delta;
    if (target < 0 || target >= cur.length) return cur;
    const next = [...cur]; [next[index], next[target]] = [next[target], next[index]];
    return next;
  });

  const save = async (event) => {
    event.preventDefault(); setBusy(true); setMessage('');
    const payload = items.map((item, i) => ({
      kind: item.kind, priority: i + 1,
      ...(isDayKind(item.kind) || (isTimeKind(item.kind) && item.day) ? { day: item.day } : {}),
      ...(isTimeKind(item.kind) ? { startTime: item.startTime, endTime: item.endTime } : {}),
      ...(item.kind === 'preferredGroup' ? { group: item.group } : {})
    }));
    try {
      const { data } = await preferencesApi.put('/me', { termId, items: payload, note });
      setMessage(data.message); await load();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to save your preferences.'); }
    finally { setBusy(false); }
  };

  const closed = term && !term.isOpen;

  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">ADVISING</span><h2>Scheduling preferences</h2><p>Tell your advisor what you would like. Preferences are not guaranteed: they cannot override mandatory courses, prerequisites, published offerings, capacity, timetable clashes, credit-hour limits or approved extra-hour rules.</p></div></div>
    {message && <div className="admin-message" role="status">{message}</div>}
    <form className="admin-card admin-form" onSubmit={save}>
      <div className="admin-form-grid">
        <label className="admin-field">Academic term<select value={termId} onChange={(e) => { setTermId(e.target.value); setMessage(''); }}>{terms.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.academicYear}</option>)}</select></label>
        {term && <p className="admin-field">Advising deadline<strong>{new Date(term.advisingDeadline).toLocaleDateString()} {term.isOpen ? '(open)' : '(closed)'}</strong></p>}
        {meta && <p className="admin-field">Last updated<strong>{new Date(meta.lastUpdatedAt).toLocaleString()}</strong></p>}
      </div>
      <div className="admin-slot-heading"><h4>Your preferences, most important first</h4>
        <button type="button" className="admin-secondary" disabled={closed || items.length >= 30} onClick={() => setItems((cur) => [...cur, blank()])}>Add preference</button></div>
      {!items.length && <p>No preferences added. You can still receive a schedule without any.</p>}
      {items.map((item, index) => <fieldset className="admin-slot" key={index} disabled={closed}><legend>Priority {index + 1}</legend>
        <div className="admin-form-grid">
          <label className="admin-field">Type<select value={item.kind} onChange={(e) => change(index, { kind: e.target.value })}>{Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          {(isDayKind(item.kind) || isTimeKind(item.kind)) && <label className="admin-field">Day<select value={item.day || ''} onChange={(e) => change(index, { day: e.target.value })}>{isTimeKind(item.kind) && <option value="">Any day</option>}{DAYS.map((d) => <option key={d}>{d}</option>)}</select></label>}
          {isTimeKind(item.kind) && <>
            <label className="admin-field">From<input type="time" value={item.startTime} onChange={(e) => change(index, { startTime: e.target.value })} required /></label>
            <label className="admin-field">To<input type="time" value={item.endTime} onChange={(e) => change(index, { endTime: e.target.value })} required /></label>
          </>}
          {item.kind === 'preferredGroup' && <label className="admin-field">Group<input value={item.group} onChange={(e) => change(index, { group: e.target.value })} placeholder="e.g. Group 3" maxLength={50} required /></label>}
        </div>
        <button type="button" className="admin-secondary" onClick={() => move(index, -1)} disabled={index === 0}>Move up</button>{' '}
        <button type="button" className="admin-secondary" onClick={() => move(index, 1)} disabled={index === items.length - 1}>Move down</button>{' '}
        <button type="button" className="admin-remove" onClick={() => setItems((cur) => cur.filter((_, i) => i !== index))}>Remove</button>
      </fieldset>)}
      <label className="admin-field">Optional note for your advisor<textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} disabled={closed} /></label>
      <button className="admin-primary" disabled={busy || closed || !termId}>{meta ? 'Update preferences' : 'Submit preferences'}</button>
      {closed && <p>The advising deadline has passed, so your preferences are read-only.</p>}
    </form>
  </section>;
}