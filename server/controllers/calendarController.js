const axios = require('axios');
const User = require('../models/User');
const StudentSchedule = require('../models/StudentSchedule');
const { makeState, readState, authorizationUrl, exchangeCode, accessToken, encrypt, decrypt, eventId } = require('../services/googleCalendar');

function oauthResultPage(status, text) {
  const safeText = text.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  return `<!doctype html><meta charset="utf-8"><title>Google Calendar</title><p>${safeText}</p><script>if (window.opener) window.opener.postMessage({type:'google-calendar-oauth',status:'${status}'},'*');setTimeout(()=>window.close(),300)</script>`;
}

exports.connect = async (req, res) => {
  try { res.json({ authorizationUrl: authorizationUrl(makeState(req.user._id)) }); }
  catch (error) { res.status(503).json({ message: error.message }); }
};
exports.status = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('+googleCalendar.refreshToken').lean();
    const refreshToken = user?.googleCalendar?.refreshToken;
    if (!refreshToken) return res.json({ connected: false });
    try {
      await accessToken(decrypt(refreshToken));
      return res.json({ connected: true });
    } catch (error) {
      const googleError = error.response?.data?.error;
      if (googleError === 'invalid_grant' || error.response?.status === 401) {
        await User.updateOne({ _id: req.user._id }, { $unset: { googleCalendar: '' } });
        return res.json({ connected: false });
      }
      return res.status(503).json({ message: 'Unable to verify the Google Calendar connection. Try again.' });
    }
  } catch (error) {
    return res.status(503).json({ message: 'Unable to verify the Google Calendar connection. Try again.' });
  }
};
exports.callback = async (req, res) => {
  try {
    if (req.query.error) return res.status(400).send(oauthResultPage('cancelled', 'Google Calendar authorization was cancelled. You can close this window.'));
    const { userId } = readState(req.query.state); const refreshToken = await exchangeCode(req.query.code);
    const user = await User.findOneAndUpdate({ _id: userId, role: { $in: ['normalStudent', 'advisingStudent', 'advisor'] } },
      { $set: { 'googleCalendar.refreshToken': encrypt(refreshToken), 'googleCalendar.connectedAt': new Date() } });
    if (!user) return res.status(404).send('Account not found. You can close this window.');
    res.send(oauthResultPage('success', 'Google Calendar connected. Return to the app and sync your schedule.'));
  } catch (error) { console.error('Google Calendar OAuth failed:', error.response?.data?.error_description || error.response?.data?.error || error.message); res.status(400).send(oauthResultPage('error', 'Unable to connect Google Calendar. Return to the app and try again.')); }
};
exports.disconnect = async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $unset: { googleCalendar: '' } });
  res.json({ message: 'Google Calendar disconnected' });
};
const dateOnly = (date) => new Date(date).toISOString().slice(0, 10);
function firstClassDate(teachingStart, dayName) {
  const date = new Date(teachingStart); const target = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(dayName);
  date.setUTCDate(date.getUTCDate() + ((target - date.getUTCDay() + 7) % 7)); return dateOnly(date);
}

async function upsertCalendarEvent(token, baseId, event) {
  const headers = { Authorization: `Bearer ${token}` };
  let lastError;
  for (let generation = 0; generation < 6; generation += 1) {
    const id = generation === 0 ? baseId : eventId(`${baseId}:restored:${generation}`);
    const payload = { ...event, id };
    const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${id}`;
    try {
      const { data } = await axios.patch(url, payload, { headers });
      return data;
    } catch (error) {
      lastError = error;
      if (error.response?.status === 404) {
        try {
          const { data } = await axios.post('https://www.googleapis.com/calendar/v3/calendars/primary/events', payload, { headers });
          return data;
        } catch (insertError) {
          lastError = insertError;
          if (insertError.response?.status === 409) continue;
          throw insertError;
        }
      }
      if (error.response?.status === 410) continue;
      throw error;
    }
  }
  throw lastError || new Error('Unable to recreate a deleted Google Calendar event');
}

exports.sync = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('+googleCalendar.refreshToken');
    if (!user?.googleCalendar?.refreshToken) return res.status(409).json({ message: 'Connect Google Calendar before syncing your schedule' });
    const schedule = await StudentSchedule.findOne({ student: user._id, status: 'processed', ...(req.body.termId ? { term: req.body.termId } : {}) })
      .sort({ updatedAt: -1 }).populate('term', 'name teachingStart teachingEnd').populate('entries.course', 'code name')
      .populate('entries.offering', 'instructors slots').lean();
    if (!schedule) return res.status(404).json({ message: 'No available schedule to synchronize' });
    const token = await accessToken(decrypt(user.googleCalendar.refreshToken)); const timezone = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';
    let synced = 0;
    let firstEventUrl;
    const desiredEventIds = new Set();
    for (const entry of schedule.entries) {
      const slot = entry.offering?.slots?.find((item) => String(item._id) === String(entry.slot)); if (!slot) continue;
      const startDate = firstClassDate(schedule.term.teachingStart, slot.day);
      if (startDate > dateOnly(schedule.term.teachingEnd)) continue;
      const until = `${dateOnly(schedule.term.teachingEnd).replaceAll('-', '')}T235959Z`;
      const id = eventId(`${user._id}:${schedule.term._id}:${entry.course.code}:${slot._id}`);
      const instructors = entry.offering.instructors || [];
      const event = { id, summary: `${entry.course.code} · ${entry.course.name}`,
        description: [`${slot.type} group ${slot.groupNumber}`, `Room: ${slot.room}`, ...instructors.map((name) => `Instructor: ${name}`)].join('\n'),
        status: 'confirmed', location: slot.room, start: { dateTime: `${startDate}T${slot.startTime}:00`, timeZone: timezone },
        end: { dateTime: `${startDate}T${slot.endTime}:00`, timeZone: timezone }, recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${until}`],
        extendedProperties: { private: { universitySchedule: 'true', termId: String(schedule.term._id) } } };
      const syncedEvent = await upsertCalendarEvent(token, id, event);
      if (syncedEvent.status !== 'confirmed') throw new Error(`Google Calendar event ${id} was not confirmed`);
      desiredEventIds.add(syncedEvent.id);
      if (!synced) firstEventUrl = syncedEvent.htmlLink;
      synced += 1;
    }
    let pageToken;
    do {
      const { data } = await axios.get('https://www.googleapis.com/calendar/v3/calendars/primary/events', { headers: { Authorization: `Bearer ${token}` }, params: { privateExtendedProperty: `termId=${schedule.term._id}`, maxResults: 2500, ...(pageToken ? { pageToken } : {}) } });
      await Promise.all((data.items || []).filter((event) => event.extendedProperties?.private?.universitySchedule === 'true' && !desiredEventIds.has(event.id)).map((event) => axios.delete(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${event.id}`, { headers: { Authorization: `Bearer ${token}` } })));
      pageToken = data.nextPageToken;
    } while (pageToken);
    res.json({ message: 'Schedule synchronized', eventsSynced: synced, term: schedule.term.name, timezone, firstEventUrl });
  } catch (error) {
    console.error('Google Calendar sync failed:', error.response?.data?.error?.message || error.message);
    if (error.response?.data?.error === 'invalid_grant' || error.response?.status === 401) {
      await User.updateOne({ _id: req.user._id }, { $unset: { googleCalendar: '' } }).catch(() => {});
    }
    res.status(502).json({ message: 'Unable to synchronize Google Calendar. Reconnect and try again.' });
  }
};
