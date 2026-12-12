import React, { useCallback, useEffect, useState } from 'react';
import { advisorApi, studentsApi } from '../services/api.js';
import useGoogleCalendar from '../hooks/useGoogleCalendar.js';

const dateLabel = (value) => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(`${value}T12:00:00Z`));
const dateHeadingLabel = (value) => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(`${value}T12:00:00Z`));
const timeLabel = (value) => value;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const groupSlotsByDate = (slots) => {
  const grouped = new Map();
  slots.forEach((slot) => {
    if (!grouped.has(slot.date)) grouped.set(slot.date, []);
    grouped.get(slot.date).push(slot);
  });
  return [...grouped.entries()];
};
const isInCurrentOrNextWeek = (slot, timeZone = 'Africa/Cairo') => {
  const weekStart = new Date(`${calendarToday(timeZone)}T00:00:00Z`);
  const nextWeekEnd = new Date(weekStart);
  nextWeekEnd.setUTCDate(nextWeekEnd.getUTCDate() + 14);
  const slotDate = new Date(`${slot.date}T00:00:00Z`);
  return slotDate >= weekStart && slotDate < nextWeekEnd;
};
const calendarToday = (timeZone = 'Africa/Cairo') => {
  const todayLabel = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return todayLabel;
};
const addCalendarDays = (date, count) => {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + count);
  return result.toISOString().slice(0, 10);
};
const withinRequestedWeeks = (slot, requestedDate) => {
  const requested = new Date(`${requestedDate}T00:00:00Z`);
  const weekStart = new Date(requested);
  weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
  const nextWeekEnd = new Date(weekStart);
  nextWeekEnd.setUTCDate(nextWeekEnd.getUTCDate() + 14);
  const slotDate = new Date(`${slot.date}T00:00:00Z`);
  return slotDate >= weekStart && slotDate < nextWeekEnd;
};

function StudentOfficeHours() {
  const [advisor, setAdvisor] = useState(null);
  const [slots, setSlots] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [selectedWeekday, setSelectedWeekday] = useState('');
  const [topic, setTopic] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const hasOpenRequest = bookings.some((booking) => ['pending', 'offered', 'processing'].includes(booking.status));
  const studentWeekdays = WEEKDAYS.filter((day) => slots.some((slot) => WEEKDAYS[new Date(`${slot.date}T12:00:00Z`).getUTCDay()] === day));
  const currentWeekStart = calendarToday();
  const nextWeekStart = addCalendarDays(currentWeekStart, 7);
  const chosenWeekdaySlots = slots.filter((slot) => WEEKDAYS[new Date(`${slot.date}T12:00:00Z`).getUTCDay()] === selectedWeekday);

  const load = useCallback(async () => {
    try {
      const [availability, requests] = await Promise.all([
        studentsApi.get('/me/office-hours/availability'),
        studentsApi.get('/me/office-hours/bookings')
      ]);
      setAdvisor(availability.data.advisor);
      setSlots((availability.data.slots || []).filter((slot) => isInCurrentOrNextWeek(slot, availability.data.timezone)));
      setBookings(requests.data.bookings || []);
      setSelectedSlot((current) => (availability.data.slots || []).some((item) => item.id === current && isInCurrentOrNextWeek(item, availability.data.timezone)) ? current : '');
      setMessage('');
    } catch (error) {
      setSlots([]);
      setMessage(error.response?.data?.message || 'Unable to load advisor appointment availability.');
    }
  }, []);

  useEffect(() => {
    load();
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') load(); };
    const interval = window.setInterval(refreshWhenVisible, 15000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refreshWhenVisible); document.removeEventListener('visibilitychange', refreshWhenVisible); };
  }, [load]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      const { data } = await studentsApi.post('/me/office-hours/bookings', { slotId: selectedSlot, topic });
      setTopic(''); setSelectedSlot(''); setSelectedWeekday(''); setMessage(data.message); await load();
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to send your request.'); }
    finally { setBusy(false); }
  };

  const chooseAlternative = async (booking, slotId) => {
    setBusy(true); setMessage('');
    try { const { data } = await studentsApi.patch(`/me/office-hours/bookings/${booking.id}/alternative`, { slotId }); setMessage(data.message); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to book that alternative.'); }
    finally { setBusy(false); }
  };

  const deleteBooking = async (booking) => {
    if (!window.confirm('Delete this appointment request?')) return;
    setBusy(true); setDeletingId(booking.id); setMessage('');
    try { const { data } = await studentsApi.delete(`/me/office-hours/bookings/${booking.id}`); setMessage(data.message); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to delete this appointment request.'); }
    finally { setBusy(false); setDeletingId(''); }
  };

  return <div className="office-hours-panel">
    <header className="office-hours-heading"><div><span className="admin-eyebrow">ADVISOR APPOINTMENTS</span><h3>Advisor Appointments</h3><p>Choose a free 30-minute appointment this week or next week, and tell your advisor what you need help with.</p></div><button type="button" className="admin-secondary" onClick={load}>Refresh</button></header>
    {message && <div className="admin-message" role="status">{message}</div>}
    {advisor && <p className="office-hours-advisor">Advisor: <strong>{advisor.name}</strong></p>}
    <form className="admin-card office-hours-booking-form" onSubmit={submit}>
      <div className="office-hours-student-picker"><strong>Available appointments</strong>
        {!selectedWeekday ? <div className="office-hours-weekday-list" aria-label="Choose a weekday">{WEEKDAYS.map((day) => { const count = slots.filter((slot) => WEEKDAYS[new Date(`${slot.date}T12:00:00Z`).getUTCDay()] === day).length; return <button type="button" className="office-hours-weekday-option" key={day} disabled={!count} onClick={() => setSelectedWeekday(day)}><span>{day}</span><small>{count ? `${count} available` : 'No times available'}</small><span aria-hidden="true">›</span></button>; })}</div>
          : <div className="office-hours-day-slots"><div className="office-hours-day-slots-heading"><button type="button" className="office-hours-back-button" onClick={() => setSelectedWeekday('')}>‹ Back to weekdays</button></div><section className="office-hours-week-slots"><h5>This week</h5>{groupSlotsByDate(chosenWeekdaySlots.filter((slot) => slot.date < nextWeekStart)).map(([date, dateSlots]) => <div className="office-hours-slot-date-group" key={date}><h6>{dateHeadingLabel(date)}</h6><div className="office-hours-slot-choices">{dateSlots.map((slot) => <button type="button" className={`office-hours-student-time${selectedSlot === slot.id ? ' selected' : ''}`} key={slot.id} aria-pressed={selectedSlot === slot.id} onClick={() => setSelectedSlot(slot.id)}>{timeLabel(slot.startTime)}–{timeLabel(slot.endTime)}</button>)}</div></div>)}{!chosenWeekdaySlots.some((slot) => slot.date < nextWeekStart) && <p className="office-hours-empty-week">No free appointments on this weekday this week.</p>}</section><section className="office-hours-week-slots"><h5>Next week</h5>{groupSlotsByDate(chosenWeekdaySlots.filter((slot) => slot.date >= nextWeekStart)).map(([date, dateSlots]) => <div className="office-hours-slot-date-group" key={date}><h6>{dateHeadingLabel(date)}</h6><div className="office-hours-slot-choices">{dateSlots.map((slot) => <button type="button" className={`office-hours-student-time${selectedSlot === slot.id ? ' selected' : ''}`} key={slot.id} aria-pressed={selectedSlot === slot.id} onClick={() => setSelectedSlot(slot.id)}>{timeLabel(slot.startTime)}–{timeLabel(slot.endTime)}</button>)}</div></div>)}{!chosenWeekdaySlots.some((slot) => slot.date >= nextWeekStart) && <p className="office-hours-empty-week">No free appointments on this weekday next week.</p>}</section></div>}
      </div>
      {!slots.length && !message && <p>No free appointments are currently available. Check again later.</p>}
      <label className="admin-field">What do you need help with?<textarea value={topic} onChange={(event) => setTopic(event.target.value)} maxLength={1000} rows={3} required placeholder="For example: I have trouble understanding thermodynamics chapter 3." /></label>
      {hasOpenRequest && <p className="office-hours-hint">Resolve or delete your open request before submitting another one.</p>}
      <div className="office-hours-form-footer"><small>{topic.length}/1000</small><button className="admin-primary" disabled={busy || hasOpenRequest || !selectedSlot || !topic.trim()}>{busy ? 'Sending…' : hasOpenRequest ? 'Request already open' : 'Request appointment'}</button></div>
    </form>
    <section className="admin-card office-hours-bookings"><h4>Your appointment requests</h4>
      {bookings.length ? <div className="office-hours-booking-list">{bookings.map((booking) => <article className="office-hours-booking-card" key={booking.id}>
        <div className="office-hours-booking-top"><strong>{dateLabel(booking.date)} · {booking.startTime}–{booking.endTime}</strong><div className="office-hours-booking-actions"><span className={`office-hours-status status-${booking.status}`}>{booking.status === 'offered' ? 'Alternatives offered' : booking.status}</span><button type="button" className="admin-secondary office-hours-delete-button" disabled={busy} onClick={() => deleteBooking(booking)}>{deletingId === booking.id ? 'Deleting…' : 'Delete request'}</button></div></div>
        <p>{booking.topic}</p><small>Advisor: {booking.advisor?.name || 'Assigned advisor'}</small>
        {booking.rejectionReason && <p className="office-hours-reason"><strong>Advisor’s reason:</strong> {booking.rejectionReason}</p>}
        {booking.status === 'offered' && <div className="office-hours-alternatives"><strong>Choose an alternative</strong>{booking.alternatives.map((alternative) => <button type="button" className="admin-secondary" key={alternative.id} disabled={busy} onClick={() => chooseAlternative(booking, alternative.id)}>{dateLabel(alternative.date)} · {alternative.startTime}–{alternative.endTime}</button>)}</div>}
      </article>)}</div> : <p>You haven’t requested an advisor appointment yet.</p>}
    </section>
  </div>;
}

function AdvisorOfficeHours() {
  const [windows, setWindows] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [weekday, setWeekday] = useState('Monday');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [reasonById, setReasonById] = useState({});
  const [rejectingId, setRejectingId] = useState('');
  const [alternativesById, setAlternativesById] = useState({});
  const [selectionNoticeById, setSelectionNoticeById] = useState({});
  const [alternativeDayById, setAlternativeDayById] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const calendar = useGoogleCalendar({ enabled: true });

  const load = useCallback(async () => {
    try {
      const [windowData, bookingData] = await Promise.all([advisorApi.get('/office-hours/windows'), advisorApi.get('/office-hours/bookings')]);
      setWindows(windowData.data.windows || []); setBookings(bookingData.data.bookings || []);
      setMessage('');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load advisor appointments.'); }
  }, []);
  useEffect(() => {
    load();
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') load(); };
    const interval = window.setInterval(refreshWhenVisible, 15000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refreshWhenVisible); document.removeEventListener('visibilitychange', refreshWhenVisible); };
  }, [load]);

  const connectCalendar = async () => { const connected = await calendar.connect(); if (connected) { setMessage('Google Calendar permissions updated.'); await load(); } else setMessage(calendar.error || 'Google Calendar could not connect. Try again.'); };
  const addWindow = async (event) => {
    event.preventDefault(); setBusy(true); setMessage('');
    try { const { data } = await advisorApi.post('/office-hours/windows', { weekday, startTime, endTime }); setMessage(data.message); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to add this appointment window.'); }
    finally { setBusy(false); }
  };
  const removeWindow = async (windowId) => {
    setBusy(true); setMessage('');
    try { const { data } = await advisorApi.delete(`/office-hours/windows/${windowId}`); setMessage(data.message); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to remove this window.'); }
    finally { setBusy(false); }
  };
  const decide = async (booking, decision) => {
    setBusy(true); setMessage('');
    try {
      const { data } = await advisorApi.patch(`/office-hours/bookings/${booking.id}/decision`, { decision, reason: reasonById[booking.id] || '', alternativeSlotIds: alternativesById[booking.id] || [] });
      setBookings((current) => current.map((item) => item.id === booking.id ? data.booking : item));
      setMessage(data.message); setRejectingId('');
      setAlternativesById((current) => ({ ...current, [booking.id]: [] }));
      setReasonById((current) => ({ ...current, [booking.id]: '' }));
      await load();
    }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to update this request.'); }
    finally { setBusy(false); }
  };
  const deleteBooking = async (booking) => {
    if (!window.confirm('Delete this student appointment request?')) return;
    setBusy(true); setDeletingId(booking.id); setMessage('');
    try { const { data } = await advisorApi.delete(`/office-hours/bookings/${booking.id}`); setMessage(data.message); await load(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to delete this appointment request.'); }
    finally { setBusy(false); setDeletingId(''); }
  };
  const toggleAlternative = (bookingId, slotId, checked) => {
    const selected = alternativesById[bookingId] || [];
    if (checked && selected.length >= 3) {
      setSelectionNoticeById((current) => ({ ...current, [bookingId]: 'You can choose up to 3 alternative times.' }));
      window.setTimeout(() => setSelectionNoticeById((current) => ({ ...current, [bookingId]: '' })), 2500);
      return;
    }
    setAlternativesById((current) => ({ ...current, [bookingId]: checked ? [...(current[bookingId] || []), slotId] : (current[bookingId] || []).filter((id) => id !== slotId) }));
    setSelectionNoticeById((current) => ({ ...current, [bookingId]: '' }));
  };
  const freeAlternativeSlots = windows.flatMap((window) => window.slots.filter((slot) => slot.isFree).map((slot) => ({ ...slot, weekday: window.weekday })));

  return <div className="office-hours-panel">
    <header className="office-hours-heading"><div><span className="admin-eyebrow">ADVISOR APPOINTMENTS</span><h3>Advisor Appointments</h3><p>Set your recurring weekday availability and respond to student requests.</p></div><button type="button" className="admin-secondary" onClick={load}>Refresh</button></header>
    {message && <div className="admin-message" role="status">{message}</div>}
    <section className="admin-card office-hours-calendar-card"><div><h4>Google Calendar</h4><p>Calendar conflicts are hidden from students and checked again before confirming an appointment. Reconnect if you recently changed permissions.</p></div>
      {calendar.status === 'connected' && <span className="office-hours-calendar-connected">Connected</span>}<button type="button" className={calendar.status === 'connected' ? 'admin-secondary' : 'admin-primary'} onClick={connectCalendar} disabled={['loading', 'connecting'].includes(calendar.status)}>{calendar.status === 'connecting' ? 'Connecting…' : calendar.status === 'loading' ? 'Checking…' : calendar.status === 'connected' ? 'Reconnect Google Calendar' : 'Connect Google Calendar'}</button>
      {calendar.error && <p className="office-hours-inline-error" role="status">{calendar.error}</p>}
    </section>
    <form className="admin-card office-hours-window-form" onSubmit={addWindow}>
      <h4>Add weekly availability</h4><p>Students can book available 30-minute appointments up to 30 days ahead. End times must align with a full appointment.</p>
      <div className="office-hours-window-fields"><label className="admin-field">Weekday<select value={weekday} onChange={(event) => setWeekday(event.target.value)}>{WEEKDAYS.map((day) => <option key={day} value={day}>{day}</option>)}</select></label><label className="admin-field">Start time<input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} required /></label><label className="admin-field">End time<input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} required /></label><button className="admin-primary" disabled={busy || calendar.status !== 'connected'}>{busy ? 'Saving…' : 'Add weekly hours'}</button></div>
    </form>
    <section className="admin-card office-hours-window-list"><h4>Published availability</h4>
      {windows.length ? windows.map((window) => <article className="office-hours-window-row" key={window.id}><div><strong>Every {window.weekday}</strong><span>{window.startTime}–{window.endTime}</span><small>{window.slots.filter((slot) => slot.isFree).length} free future slots in the next 30 days · {window.slots.filter((slot) => slot.status !== 'available').length} requested or booked</small></div><button type="button" className="admin-remove" disabled={busy} onClick={() => removeWindow(window.id)}>Remove weekly hours</button></article>) : <p>No weekly availability published.</p>}
    </section>
    <section className="admin-card office-hours-bookings"><h4>Student requests</h4>
      {bookings.length ? <div className="office-hours-booking-list">{bookings.map((booking) => {
        const bookingSlots = freeAlternativeSlots.filter((slot) => withinRequestedWeeks(slot, booking.date));
        return <article className="office-hours-booking-card" key={booking.id}>
        <div className="office-hours-booking-top"><strong>{booking.student?.name || 'Student'} · {dateLabel(booking.date)} · {booking.startTime}–{booking.endTime}</strong><div className="office-hours-booking-actions"><span className={`office-hours-status status-${booking.status}`}>{booking.status === 'offered' ? 'Alternatives offered' : booking.status}</span><button type="button" className="admin-secondary office-hours-delete-button" disabled={busy} onClick={() => deleteBooking(booking)}>{deletingId === booking.id ? 'Deleting…' : 'Delete request'}</button></div></div>
        <p>{booking.topic}</p><small>{booking.student?.studentId || booking.student?.email}</small>
        {booking.status === 'pending' && <div className="office-hours-decision-actions"><div><button type="button" className="admin-primary" disabled={busy} onClick={() => decide(booking, 'accepted')}>Accept</button>{rejectingId !== booking.id && <button type="button" className="admin-secondary" disabled={busy} onClick={() => setRejectingId(booking.id)}>Reject</button>}</div>
          {rejectingId === booking.id && <div className="office-hours-rejection-panel"><p className="office-hours-hint">Choose up to 3 free alternatives in the requested week or the following week. It’s best to choose the same day when possible. If you’re unavailable throughout both weeks, leave the alternatives empty and explain that you’re unavailable during this period in the reason below.</p>
            <div className="office-hours-alternative-browser" key={alternativeDayById[booking.id] || 'days'}>
              {!alternativeDayById[booking.id] ? <div className="office-hours-weekday-list" aria-label="Choose a weekday">{WEEKDAYS.map((day) => { const count = bookingSlots.filter((slot) => slot.weekday === day).length; return <button type="button" className="office-hours-weekday-option" key={day} disabled={!count} onClick={() => setAlternativeDayById((current) => ({ ...current, [booking.id]: day }))}><span>{day}</span><small>{count ? `${count} available` : 'No times available'}</small><span aria-hidden="true">›</span></button>; })}</div>
              : <div className="office-hours-day-slots"><div className="office-hours-day-slots-heading"><button type="button" className="office-hours-back-button" onClick={() => setAlternativeDayById((current) => ({ ...current, [booking.id]: '' }))}>‹ Back to weekdays</button></div>{groupSlotsByDate(bookingSlots.filter((slot) => slot.weekday === alternativeDayById[booking.id])).map(([date, dateSlots]) => <section className="office-hours-week-slots" key={date}><h5>{dateHeadingLabel(date)}</h5><div className="office-hours-slot-choices">{dateSlots.map((slot) => <label className={(alternativesById[booking.id] || []).includes(slot.id) ? 'selected' : ''} key={slot.id}><input type="checkbox" checked={(alternativesById[booking.id] || []).includes(slot.id)} disabled={busy} onChange={(event) => toggleAlternative(booking.id, slot.id, event.target.checked)} /><span><strong>{slot.startTime}–{slot.endTime}</strong></span></label>)}</div></section>)}</div>}
            </div><small className="office-hours-selection-count">{(alternativesById[booking.id] || []).length}/3 selected</small>{selectionNoticeById[booking.id] && <small className="office-hours-selection-notice" role="status">{selectionNoticeById[booking.id]}</small>}<label className="admin-field">Reason {(alternativesById[booking.id] || []).length === 0 ? '(required when no alternatives are offered)' : '(optional)'}<textarea value={reasonById[booking.id] || ''} maxLength={1000} rows={2} onChange={(event) => setReasonById((current) => ({ ...current, [booking.id]: event.target.value }))} placeholder={(alternativesById[booking.id] || []).length === 0 ? 'Explain that you’re unavailable during the requested week and the following week' : 'Why this time doesn’t work for you'} /></label><div className="office-hours-rejection-actions"><button type="button" className="admin-primary" disabled={busy || (!(alternativesById[booking.id] || []).length && !reasonById[booking.id]?.trim())} onClick={() => decide(booking, 'rejected')}>{busy ? 'Sending…' : (alternativesById[booking.id] || []).length ? 'Send rejection and alternatives' : 'Send rejection'}</button><button type="button" className="admin-secondary" disabled={busy} onClick={() => setRejectingId('')}>Cancel</button></div></div>}
        </div>}
        {booking.status !== 'accepted' && booking.rejectionReason && <p className="office-hours-reason"><strong>Reason:</strong> {booking.rejectionReason}</p>}
        {booking.status === 'offered' && booking.alternatives?.length > 0 && <p className="office-hours-alternative-summary"><strong>Alternatives offered:</strong> {booking.alternatives.map((item) => `${dateLabel(item.date)} ${item.startTime}`).join(' · ')}</p>}
      </article>;
      })}</div> : <p>No appointment requests yet.</p>}
    </section>
  </div>;
}

export default function OfficeHours({ user }) {
  return user.role === 'advisor' ? <AdvisorOfficeHours /> : <StudentOfficeHours />;
}
