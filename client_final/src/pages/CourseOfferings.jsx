import React, { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../services/api.js';
import { isRoomCodeValid, ROOM_CODE_PATTERN } from '../utils/roomCode.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';

const blankSlot = () => ({ type: 'lecture', groupNumber: '', day: 'Sunday', startTime: '', endTime: '', room: '', maximumCapacity: '' });
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const periods = [
  { label: 'Period 1 · 8:15–9:45', startTime: '08:15', endTime: '09:45' },
  { label: 'Period 2 · 10:00–11:30', startTime: '10:00', endTime: '11:30' },
  { label: 'Period 3 · 11:45–1:15', startTime: '11:45', endTime: '13:15' },
  { label: 'Period 4 · 1:45–3:15', startTime: '13:45', endTime: '15:15' },
  { label: 'Period 5 · 3:45–5:15', startTime: '15:45', endTime: '17:15' }
];

export default function CourseOfferings() {
  const { requestConfirmation } = useConfirmation();
  const [terms, setTerms] = useState([]);
  const [courses, setCourses] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [termId, setTermId] = useState('');
  const [sourceTermId, setSourceTermId] = useState('');
  const [copyResult, setCopyResult] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [editSlotId, setEditSlotId] = useState('');
  const [slotDraft, setSlotDraft] = useState(null);
  const [editOffering, setEditOffering] = useState(false);
  const [offeringDraft, setOfferingDraft] = useState(null);
  const [form, setForm] = useState({ courseId: '', instructors: '', eligibleMajors: '', eligibleSemesters: '', published: false, slots: [blankSlot()] });
  const [formOpen, setFormOpen] = useState(false);
  const formPanelRef = useDialogFocus(formOpen, () => setFormOpen(false));
  const offeringDetailsRef = useDialogFocus(Boolean(selected), () => setSelected(null));
  const targetTerm = terms.find((term) => term._id === termId);
  const previousTerms = targetTerm ? terms.filter((term) => term._id !== targetTerm._id && new Date(term.termStart) < new Date(targetTerm.termStart)) : [];

  const load = useCallback(async () => {
    try {
      const [termResult, courseResult] = await Promise.all([adminApi.get('/terms'), adminApi.get('/courses')]);
      setTerms(termResult.data.terms);
      setCourses(courseResult.data.courses);
      setTermId((current) => current || termResult.data.terms[0]?._id || '');
      setSourceTermId((current) => current || termResult.data.terms.find((term) => term._id !== termResult.data.terms[0]?._id)?._id || '');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load terms and courses.'); }
  }, []);

  const loadOfferings = useCallback(async () => {
    if (!termId) { setOfferings([]); return; }
    try {
      const response = await adminApi.get('/offerings', { params: { termId } });
      setOfferings(response.data.offerings);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load course offerings.'); }
  }, [termId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadOfferings(); }, [loadOfferings]);

  const updateSlot = (index, key, value) => setForm((current) => ({ ...current, slots: current.slots.map((slot, slotIndex) => slotIndex === index ? { ...slot, [key]: key === 'room' ? value.toUpperCase() : value } : slot) }));
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setMessage('');
    if (form.slots.some((slot) => !isRoomCodeValid(slot.room))) { setMessage('Use a room code such as A1.105 for every teaching group.'); setBusy(false); return; }
    try {
      await adminApi.post('/offerings', {
        ...form, termId,
        instructors: form.instructors.split(/[;,]/).map((item) => item.trim()).filter(Boolean),
        eligibleMajors: form.eligibleMajors.split(/[;,]/).map((item) => item.trim()).filter(Boolean),
        eligibleSemesters: form.eligibleSemesters.split(/[;,]/).map((item) => Number(item.trim())).filter(Boolean),
        slots: form.slots.map((slot) => ({ ...slot, maximumCapacity: Number(slot.maximumCapacity) }))
      });
      setMessage('Course offering created.');
      setForm({ courseId: '', instructors: '', eligibleMajors: '', eligibleSemesters: '', published: false, slots: [blankSlot()] });
      await loadOfferings();
      setFormOpen(false);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to create this offering.'); }
    finally { setBusy(false); }
  };

  const refresh = async (offeringId = selected?._id) => {
    const response = await adminApi.get('/offerings', { params: { termId } });
    setOfferings(response.data.offerings);
    setSelected(response.data.offerings.find((item) => item._id === offeringId) || null);
  };
  const saveOffering = async () => {
    setBusy(true); setMessage('');
    try {
      await adminApi.patch(`/offerings/${selected._id}`, {
        ...offeringDraft,
        instructors: offeringDraft.instructors.split(/[;,]/).map((value) => value.trim()).filter(Boolean),
        eligibleMajors: offeringDraft.eligibleMajors.split(/[;,]/).map((value) => value.trim()).filter(Boolean),
        eligibleSemesters: offeringDraft.eligibleSemesters.split(/[;,]/).map((value) => Number(value.trim())).filter(Boolean)
      });
      setMessage('Course offering updated.'); setEditOffering(false); await refresh();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to update this offering.'); }
    finally { setBusy(false); }
  };
  const saveSlot = async () => {
    if (!isRoomCodeValid(slotDraft?.room)) { setMessage('Use a room code such as A1.105.'); return; }
    setBusy(true); setMessage('');
    try {
      await adminApi.put(`/offerings/${selected._id}/slots/${editSlotId}`, { ...slotDraft, maximumCapacity: Number(slotDraft.maximumCapacity) });
      setMessage('Teaching group updated.'); setEditSlotId(''); setSlotDraft(null); await refresh();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to update this teaching group.'); }
    finally { setBusy(false); }
  };
  const deleteSlot = async (slot) => {
    requestConfirmation({ action: 'delete', itemName: `${slot.type} group ${slot.groupNumber}`, successMessage: 'Teaching group deleted.', onConfirm: async () => {
      setBusy(true); setMessage('');
      try { await adminApi.delete(`/offerings/${selected._id}/slots/${slot._id}`); setMessage('Teaching group deleted.'); await refresh(); }
      catch (error) { const text = error.response?.data?.message || 'Unable to delete this teaching group.'; setMessage(text); throw new Error(text); }
      finally { setBusy(false); }
    } });
  };
  const deleteOffering = async () => {
    const offering = selected;
    if (!offering) return;
    requestConfirmation({ action: 'delete', itemName: `${offering.course?.code || 'Course'} offering`, successMessage: 'Course offering deleted.', onConfirm: async () => {
      setBusy(true); setMessage('');
      try { await adminApi.delete(`/offerings/${offering._id}`); setMessage('Course offering deleted.'); setSelected(null); await loadOfferings(); }
      catch (error) { const text = error.response?.data?.message || 'Unable to delete this offering.'; setMessage(text); throw new Error(text); }
      finally { setBusy(false); }
    } });
  };

  const removeNewSlot = (index) => {
    const slot = form.slots[index];
    if (!slot) return;
    requestConfirmation({ action: 'remove', itemName: `${slot.type} group ${index + 1} from the new offering`, successMessage: 'Teaching group removed from the form.', onConfirm: async () => {
      setForm((current) => ({ ...current, slots: current.slots.filter((_, slotIndex) => slotIndex !== index) }));
    } });
  };
  const duplicateTermOfferings = async () => {
    const source = terms.find((term) => term._id === sourceTermId);
    if (!source || !termId) return;
    setBusy(true); setMessage(''); setCopyResult(null);
    try {
      const { data } = await adminApi.post('/offerings/duplicate', { sourceTermId: source._id, targetTermId: termId });
      setCopyResult(data);
      setMessage(`${data.message}: ${data.createdCount} created, ${data.skippedCount} skipped, ${data.conflictCount} conflicts flagged.`);
      await loadOfferings();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to copy offerings.'); }
    finally { setBusy(false); }
  };

  return <div className="admin-offerings">
    {message && <div className="admin-message" role="status">{message}</div>}
    <div className="admin-term-picker"><label className="admin-field">Academic term<select value={termId} onChange={(event) => { const nextTermId = event.target.value; const nextTarget = terms.find((term) => term._id === nextTermId); const eligibleSources = nextTarget ? terms.filter((term) => term._id !== nextTermId && new Date(term.termStart) < new Date(nextTarget.termStart)) : []; setTermId(nextTermId); setSourceTermId((current) => eligibleSources.some((term) => term._id === current) ? current : eligibleSources[0]?._id || ''); setSelected(null); setCopyResult(null); }}>{terms.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.academicYear} · {term.season}</option>)}</select></label><span>{offerings.length} course offerings</span></div>
    {terms.length > 1 && <div className="admin-card admin-form"><h3>Duplicate offerings from a previous term</h3><p>Copies course groups and eligibility into the selected term as unpublished drafts. Existing target offerings are skipped.</p><div className="schedule-viewer-controls"><label className="admin-field">Source term<select value={sourceTermId} onChange={(event) => setSourceTermId(event.target.value)} disabled={!previousTerms.length}>{previousTerms.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.academicYear} · {term.season}</option>)}</select>{!previousTerms.length && <small>Select a target term that has an earlier academic term.</small>}</label><button type="button" className="admin-primary" disabled={busy || !sourceTermId || !termId || sourceTermId === termId || !previousTerms.some((term) => term._id === sourceTermId)} onClick={duplicateTermOfferings}>Copy as drafts</button></div>{copyResult?.conflicts?.length > 0 && <div className="admin-message" role="status"><strong>Review flagged timetable conflicts before publishing:</strong><ul>{copyResult.conflicts.map((conflict, index) => <li key={`${conflict.courseCode}-${index}`}>{conflict.courseCode} conflicts with {conflict.conflictingCourseCode || 'an existing offering'} ({conflict.conflict}) on {conflict.day} {conflict.startTime}–{conflict.endTime}.</li>)}</ul></div>}{copyResult?.skipped?.length > 0 && <p>Skipped: {copyResult.skipped.map((item) => `${item.courseCode || item.offeringId} — ${item.reason}`).join('; ')}</p>}</div>}
    {!terms.length && <div className="admin-card"><p>Create an academic term first to manage course offerings.</p></div>}
    {terms.length > 0 && <div className="academic-setup-content">
      {formOpen && <div className="filter-menu-overlay academic-setup-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false); }}><aside ref={formPanelRef} tabIndex={-1} className="filter-menu-panel academic-setup-drawer academic-offering-drawer" role="dialog" aria-modal="true" aria-labelledby="create-offering-title"><header className="filter-menu-header"><div><span className="admin-eyebrow">COURSE OFFERINGS</span><h2 id="create-offering-title">Create a course offering</h2><p>Assign a catalogue course, instructors, eligible students and teaching groups.</p></div><button type="button" className="filter-menu-close" aria-label="Close create offering panel" onClick={() => setFormOpen(false)}>×</button></header><div className="academic-setup-drawer-content">
      <form className="admin-form" onSubmit={submit}>
        <label className="admin-field">Catalogue course<select required value={form.courseId} onChange={(event) => setForm({ ...form, courseId: event.target.value })}><option value="">Select a course</option>{courses.map((course) => <option key={course._id} value={course._id}>{course.code} · {course.name}</option>)}</select></label>
        <div className="admin-form-grid">
          <label className="admin-field">Instructor(s)<input value={form.instructors} onChange={(event) => setForm({ ...form, instructors: event.target.value })} placeholder="Names or GUC emails; separate with commas" /></label>
          <label className="admin-field">Eligible majors<input value={form.eligibleMajors} onChange={(event) => setForm({ ...form, eligibleMajors: event.target.value })} placeholder="CS, DMET" /></label>
          <label className="admin-field">Eligible semesters<input value={form.eligibleSemesters} onChange={(event) => setForm({ ...form, eligibleSemesters: event.target.value })} placeholder="1, 2, 3" /></label>
          <label className="admin-field">Publication status<select value={String(form.published)} onChange={(event) => setForm({ ...form, published: event.target.value === 'true' })}><option value="false">Draft</option><option value="true">Published</option></select></label>
        </div>
        <div className="admin-slot-heading"><h4>Lecture, tutorial and lab groups</h4><button type="button" className="admin-secondary" onClick={() => setForm((current) => ({ ...current, slots: [...current.slots, blankSlot()] }))}>Add group</button></div>
        {form.slots.map((slot, index) => <fieldset className="admin-slot" key={index}><legend>Group {index + 1}</legend>{form.slots.length > 1 && <button type="button" className="admin-remove" onClick={() => removeNewSlot(index)}>Remove</button>}<div className="admin-form-grid">
          <label className="admin-field">Component<select value={slot.type} onChange={(event) => updateSlot(index, 'type', event.target.value)}><option value="lecture">Lecture</option><option value="tutorial">Tutorial</option><option value="lab">Lab</option></select></label>
          <label className="admin-field">Group number<input required value={slot.groupNumber} onChange={(event) => updateSlot(index, 'groupNumber', event.target.value)} placeholder="1" /></label>
          <label className="admin-field">Day<select value={slot.day} onChange={(event) => updateSlot(index, 'day', event.target.value)}>{days.map((day) => <option key={day}>{day}</option>)}</select></label>
          <label className="admin-field">Room<input required value={slot.room} onChange={(event) => updateSlot(index, 'room', event.target.value)} pattern={ROOM_CODE_PATTERN} maxLength={6} placeholder="A1.105" title="Use a room code such as A1.105." autoCapitalize="characters" /></label>
          <label className="admin-field">Period<select required value={`${slot.startTime}-${slot.endTime}`} onChange={(event) => { const period = periods.find((item) => `${item.startTime}-${item.endTime}` === event.target.value); if (period) { updateSlot(index, 'startTime', period.startTime); updateSlot(index, 'endTime', period.endTime); } }}><option value="">Select period</option>{periods.map((period) => <option key={period.startTime} value={`${period.startTime}-${period.endTime}`}>{period.label}</option>)}</select></label>
          <label className="admin-field">Maximum capacity<input required type="number" min="1" value={slot.maximumCapacity} onChange={(event) => updateSlot(index, 'maximumCapacity', event.target.value)} /></label>
        </div></fieldset>)}
        <button className="admin-primary" disabled={busy || !courses.length}>Create offering</button>
      </form></div></aside></div>}
      <div className="admin-card"><div className="admin-card-title academic-setup-card-heading"><div><h3>Offerings for this term</h3><p>Select a course to view all of its details and groups.</p></div><button type="button" className="admin-primary" onClick={() => setFormOpen(true)} disabled={!courses.length}>Create a course offering</button></div><div className="admin-course-list academic-catalogue-list academic-offerings-list">{offerings.map((offering) => <button key={offering._id} className={`admin-course-row ${selected?._id === offering._id ? 'selected' : ''}`} onClick={() => setSelected(offering)}><span><strong>{offering.course?.code} · {offering.course?.name}</strong><small>{offering.slots?.length || 0} groups</small></span><span className={`admin-tag ${offering.published ? 'published' : ''}`}>{offering.published ? 'Published' : 'Draft'}</span></button>)}{!offerings.length && <p>No offerings for this term yet.</p>}</div>
      </div>
      {selected && <div className="filter-menu-overlay academic-setup-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSelected(null); setEditOffering(false); setEditSlotId(''); setSlotDraft(null); } }}><aside ref={offeringDetailsRef} tabIndex={-1} className="filter-menu-panel academic-setup-drawer academic-offering-drawer" role="dialog" aria-modal="true" aria-labelledby="offering-details-title"><header className="filter-menu-header"><div><span className="admin-eyebrow">OFFERING DETAILS</span><h2 id="offering-details-title">{selected.course?.code} · {selected.course?.name}</h2><p>{selected.term?.name} · {selected.term?.academicYear} · {selected.term?.season}</p></div><button type="button" className="filter-menu-close" aria-label="Close offering details" onClick={() => { setSelected(null); setEditOffering(false); setEditSlotId(''); setSlotDraft(null); }}>×</button></header><div className="academic-setup-drawer-content"><div className="admin-course-detail academic-course-detail-panel-content"><dl><div><dt>Course type / credit hours</dt><dd>{selected.course?.category} · {selected.course?.creditHours}</dd></div><div><dt>Faculty / major</dt><dd>{selected.course?.faculty} / {selected.course?.major}</dd></div></dl>
          <div className="admin-actions"><button className="admin-secondary" disabled={busy} onClick={() => { setOfferingDraft({ instructors: selected.instructors?.join(', ') || '', eligibleMajors: selected.eligibleMajors?.join(', ') || '', eligibleSemesters: selected.eligibleSemesters?.join(', ') || '', published: selected.published }); setEditOffering((value) => !value); }}>Edit offering</button><button className="admin-secondary" disabled={busy} onClick={deleteOffering}>Delete offering</button></div>
          {editOffering && offeringDraft && <div className="admin-form-grid admin-edit-form"><label className="admin-field">Instructor(s)<input value={offeringDraft.instructors} onChange={(e) => setOfferingDraft({ ...offeringDraft, instructors: e.target.value })} /></label><label className="admin-field">Eligible majors<input value={offeringDraft.eligibleMajors} onChange={(e) => setOfferingDraft({ ...offeringDraft, eligibleMajors: e.target.value })} /></label><label className="admin-field">Eligible semesters<input value={offeringDraft.eligibleSemesters} onChange={(e) => setOfferingDraft({ ...offeringDraft, eligibleSemesters: e.target.value })} /></label><label className="admin-field">Publication status<select value={String(offeringDraft.published)} onChange={(e) => setOfferingDraft({ ...offeringDraft, published: e.target.value === 'true' })}><option value="false">Draft / unpublished</option><option value="true">Published</option></select></label><button className="admin-primary" disabled={busy} onClick={saveOffering}>Save offering</button></div>}
          <h4>Teaching groups</h4><div className="admin-slot-list">{selected.slots?.map((slot) => <article key={slot._id}><strong>{slot.type} group {slot.groupNumber}</strong><span>{slot.day}, {slot.startTime}–{slot.endTime} · {slot.room}</span><span>Capacity {slot.assignedStudentCount}/{slot.maximumCapacity} assigned · {Math.max(0, slot.maximumCapacity - slot.assignedStudentCount)} remaining</span><div className="admin-actions"><button className="admin-secondary" disabled={busy} onClick={() => { setEditSlotId(slot._id); setSlotDraft({ type: slot.type, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room, maximumCapacity: slot.maximumCapacity }); }}>Edit group</button><button className="admin-secondary" disabled={busy} onClick={() => deleteSlot(slot)}>Delete group</button></div>{editSlotId === slot._id && slotDraft && <div className="admin-form-grid admin-edit-form">{[['type','Component'],['groupNumber','Group number'],['day','Day'],['room','Room'],['startTime','Start time'],['endTime','End time'],['maximumCapacity','Maximum capacity']].map(([key,label]) => <label className="admin-field" key={key}>{label}{key === 'type' || key === 'day' ? <select value={slotDraft[key]} onChange={(e) => setSlotDraft({ ...slotDraft, [key]: e.target.value })}>{(key === 'type' ? ['lecture','tutorial','lab'] : days).map((value) => <option key={value} value={value}>{value}</option>)}</select> : <input type={key === 'startTime' || key === 'endTime' ? 'time' : key === 'maximumCapacity' ? 'number' : 'text'} min={key === 'maximumCapacity' ? 1 : undefined} pattern={key === 'room' ? ROOM_CODE_PATTERN : undefined} maxLength={key === 'room' ? 6 : undefined} placeholder={key === 'room' ? 'A1.105' : undefined} title={key === 'room' ? 'Use a room code such as A1.105.' : undefined} autoCapitalize={key === 'room' ? 'characters' : undefined} value={slotDraft[key]} onChange={(e) => setSlotDraft({ ...slotDraft, [key]: key === 'room' ? e.target.value.toUpperCase() : e.target.value })} />}</label>)}<button className="admin-primary" disabled={busy} onClick={saveSlot}>Save group</button></div>}</article>)}</div></div></div></aside></div>}
    </div>}
  </div>;
}
