import React, { useCallback, useEffect, useState } from 'react';
import { preferencesApi } from '../services/api.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';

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
export default function SchedulingPreferences({ embedded = false }) {
  const { requestConfirmation } = useConfirmation();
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
      setMeta(data.preferences ? { submittedAt: data.preferences.submittedAt, lastUpdatedAt: data.preferences.lastUpdatedAt, hasPreferences: Boolean(data.preferences.items?.length) } : null);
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

  const removePreference = (index) => {
    if (index === 0 || !items[index]) return;
    const label = `${KIND_LABELS[items[index].kind]}${describeItem(items[index]) ? ` · ${describeItem(items[index])}` : ''}`;
    requestConfirmation({ action: 'remove', itemName: label, successMessage: 'Preference removed.', onConfirm: async () => setItems((current) => index > 0 ? current.filter((_, itemIndex) => itemIndex !== index) : current) });
  };

  const save = async (event) => {
    event.preventDefault();
    if (items.length === 0 && meta?.hasPreferences) {
      setMessage('Keep at least one preference in your list.');
      return;
    }
    setBusy(true); setMessage('');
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

  return <section className={`admin-workspace preferences-page${embedded ? ' preferences-embedded' : ''}`}>
    {!embedded && <div className="admin-heading preferences-heading">
      <div><span className="admin-eyebrow">ADVISING</span><h2>Scheduling Preferences</h2></div>
      {meta && <p className="preferences-updated"><span>Last updated</span><strong>{new Date(meta.lastUpdatedAt).toLocaleString()}</strong></p>}
    </div>}
    {embedded && meta && <p className="preferences-updated preferences-embedded-updated"><span>Last updated</span><strong>{new Date(meta.lastUpdatedAt).toLocaleString()}</strong></p>}
    {message && <div className="admin-message" role="status">{message}</div>}
    <form className="admin-card admin-form" onSubmit={save}>
      <div className="admin-form-grid preferences-term-grid">
        <label className="admin-field">Academic Term<select value={termId} onChange={(e) => { setTermId(e.target.value); setMessage(''); }}>{terms.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.academicYear}</option>)}</select></label>
        {term && <div className="admin-field preferences-deadline"><span>Advising Deadline</span><strong className="preferences-deadline-value">{new Date(term.advisingDeadline).toLocaleDateString()} <span className={term.isOpen ? 'is-open' : 'is-closed'}>{term.isOpen ? 'Open' : 'Closed'}</span></strong></div>}
      </div>
      <div className="admin-slot-heading"><h4>Your preferences</h4>
        <button type="button" className="admin-secondary preferences-add" disabled={closed || items.length >= 30} onClick={() => setItems((cur) => [...cur, blank()])}><span aria-hidden="true">+</span>Add Preference</button></div>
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
        <div className="preference-item-controls">
          <button type="button" className="admin-secondary preference-move" onClick={() => move(index, -1)} disabled={index === 0}><span aria-hidden="true">↑</span> Move up</button>
          <button type="button" className="admin-secondary preference-move" onClick={() => move(index, 1)} disabled={index === items.length - 1}><span aria-hidden="true">↓</span> Move down</button>
          {index > 0 && <button type="button" className="admin-remove preference-remove" onClick={() => removePreference(index)}><span aria-hidden="true">−</span>Remove</button>}
        </div>
      </fieldset>)}
      <label className="admin-field preferences-note-field"><span>Note for Your Advisor <small>(Optional)</small></span><textarea rows={4} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} disabled={closed} placeholder="Add any additional details for your advisor…" /></label>
      <button className="admin-primary preferences-save-button" disabled={busy || closed || !termId}>{meta ? 'Update preferences' : 'Submit preferences'}</button>
      {closed && <p>The advising deadline has passed, so your preferences are read-only.</p>}
    </form>
  </section>;
}
