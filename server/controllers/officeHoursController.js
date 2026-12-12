const axios = require('axios');
const User = require('../models/User');
const WeeklyOfficeHourPattern = require('../models/WeeklyOfficeHourPattern');
const OfficeHourSlot = require('../models/OfficeHourSlot');
const OfficeHourBooking = require('../models/OfficeHourBooking');
const { notifyUser } = require('../services/notifications');
const { accessToken, decrypt, eventId } = require('../services/googleCalendar');
const { timezone, localDateTime, hhmmMinutes, formatTime, formatDate, describeTime } = require('../utils/officeHoursTime');
const { WEEKDAYS, datesForWeekday } = require('../utils/officeHourSchedule');
const BOOKING_HORIZON_DAYS = 30;
const PROCESSING_RECOVERY_MS = 5 * 60 * 1000;
const requireCalendar = async (advisor) => {
  const record = await User.findById(advisor._id).select('+googleCalendar.refreshToken');
  if (!record?.googleCalendar?.refreshToken) throw Object.assign(new Error('Connect Google Calendar before managing advisor appointments.'), { status: 409 });
  try { return await accessToken(decrypt(record.googleCalendar.refreshToken)); }
  catch { throw Object.assign(new Error('Google Calendar access has expired. Reconnect it to continue.'), { status: 409 }); }
};
const getBusy = async (token, startAt, endAt) => {
  try {
    const { data } = await axios.post('https://www.googleapis.com/calendar/v3/freeBusy', {
      timeMin: startAt.toISOString(), timeMax: endAt.toISOString(), timeZone: timezone(), items: [{ id: 'primary' }]
    }, { headers: { Authorization: `Bearer ${token}` } });
    return data.calendars?.primary?.busy || [];
  } catch (error) {
    if (error.response?.status === 403) throw Object.assign(new Error('Google Calendar denied free/busy access. The calendar owner must reconnect and approve the availability permission.'), { status: 409 });
    throw error;
  }
};
const ensurePatternSlots = async (advisorId, pattern) => {
  const today = formatDate(new Date());
  const startMinute = hhmmMinutes(pattern.startTime);
  const endMinute = hhmmMinutes(pattern.endTime);
  const writes = [];
  for (const date of datesForWeekday(today, pattern.weekday, BOOKING_HORIZON_DAYS)) {
    for (let minute = startMinute; minute < endMinute; minute += 30) {
      const startAt = localDateTime(date, `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`);
      if (startAt <= new Date()) continue;
      writes.push({ updateOne: {
        filter: { advisor: advisorId, startAt, status: 'available' },
        update: { $set: { window: pattern._id }, $setOnInsert: { advisor: advisorId, status: 'available', startAt, endAt: new Date(startAt.getTime() + 30 * 60000) } },
        upsert: true
      } });
    }
  }
  if (writes.length) {
    try { await OfficeHourSlot.bulkWrite(writes, { ordered: false }); }
    catch (error) { if (error.code !== 11000 && !error.writeErrors?.every((item) => item.code === 11000)) throw error; }
  }
  await OfficeHourSlot.deleteMany({ advisor: advisorId, window: pattern._id, status: 'available', startAt: { $lte: new Date() } });
};
const recoverOrphanedClaimSlots = async (advisorId) => {
  const staleBefore = new Date(Date.now() - PROCESSING_RECOVERY_MS);
  await OfficeHourSlot.updateMany({ advisor: advisorId, status: 'pending', booking: null, updatedAt: { $lt: staleBefore } }, { $set: { status: 'available' } });
};
const currentAndNextWeekRange = () => {
  const today = new Date(`${formatDate(new Date())}T00:00:00Z`);
  const firstDay = today.toISOString().slice(0, 10);
  const lastExclusive = new Date(today);
  lastExclusive.setUTCDate(lastExclusive.getUTCDate() + 14);
  return { startAt: localDateTime(firstDay, '00:00'), endAt: localDateTime(lastExclusive.toISOString().slice(0, 10), '00:00') };
};
const isBusy = (slot, busy) => busy.some((period) => new Date(period.start) < slot.endAt && new Date(period.end) > slot.startAt);
const isWithinRequestedWeeks = (slotStart, requestedStart) => {
  const requestedDate = new Date(`${formatDate(requestedStart)}T00:00:00Z`);
  const weekStart = new Date(requestedDate);
  weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
  const nextWeekEnd = new Date(weekStart);
  nextWeekEnd.setUTCDate(nextWeekEnd.getUTCDate() + 14);
  const slotDate = new Date(`${formatDate(slotStart)}T00:00:00Z`);
  return slotDate >= weekStart && slotDate < nextWeekEnd;
};
const safeStudent = (student) => ({ id: student._id, name: student.fullName, studentId: student.studentId, email: student.email });
const safeAdvisor = (advisor) => ({ id: advisor._id, name: advisor.fullName, email: advisor.email });
const presentBooking = (booking) => ({
  id: booking._id, status: booking.status, topic: booking.topic, rejectionReason: booking.rejectionReason,
  ...describeTime(booking.startAt, booking.endAt),
  advisor: booking.advisor && safeAdvisor(booking.advisor),
  student: booking.student && safeStudent(booking.student),
  alternatives: (booking.alternatives || []).map((item) => ({ id: item.slot?._id || item.slot, ...describeTime(item.startAt, item.endAt) })),
  createdAt: booking.createdAt
});

exports.listAvailability = async (req, res) => {
  try {
    const student = req.user;
    if (!student.assignedAdvisorEmail) return res.status(409).json({ message: 'You do not have an assigned advisor.' });
    const advisor = await User.findOne({ email: student.assignedAdvisorEmail, role: 'advisor', isActive: true }).select('+googleCalendar.refreshToken');
    if (!advisor) return res.status(404).json({ message: 'Your assigned advisor is unavailable.' });
    if (!advisor.googleCalendar?.refreshToken) return res.status(409).json({ message: 'Your advisor needs to connect Google Calendar before publishing appointments.' });
    const token = await accessToken(decrypt(advisor.googleCalendar.refreshToken));
    const patterns = await WeeklyOfficeHourPattern.find({ advisor: advisor._id }).lean();
    await Promise.all(patterns.map((pattern) => ensurePatternSlots(advisor._id, pattern)));
    await recoverOrphanedClaimSlots(advisor._id);
    const range = currentAndNextWeekRange();
    const slots = await OfficeHourSlot.find({ advisor: advisor._id, window: { $in: patterns.map((pattern) => pattern._id) }, status: 'available', startAt: { $gte: range.startAt, $lt: range.endAt, $gt: new Date() } }).sort({ startAt: 1 }).lean();
    const byDate = new Map();
    for (const slot of slots) {
      const key = formatDate(slot.startAt);
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key).push(slot);
    }
    const results = [];
    for (const daySlots of byDate.values()) {
      if (!daySlots.length) continue;
      const busy = await getBusy(token, daySlots[0].startAt, daySlots[daySlots.length - 1].endAt);
      results.push(...daySlots.filter((slot) => !isBusy(slot, busy)).map((slot) => ({ id: slot._id, ...describeTime(slot.startAt, slot.endAt) })));
    }
    res.json({ advisor: safeAdvisor(advisor), timezone: timezone(), slots: results });
  } catch (error) {
    res.status(error.status || 502).json({ message: error.status ? error.message : 'Unable to check your advisor’s appointment availability.' });
  }
};

exports.createWindow = async (req, res) => {
  try {
    const { weekday, startTime, endTime } = req.body || {};
    if (!WEEKDAYS.includes(weekday) || !/^\d{2}:\d{2}$/.test(String(startTime || '')) || !/^\d{2}:\d{2}$/.test(String(endTime || ''))) return res.status(400).json({ message: 'Choose a weekday and valid start and end times.' });
    if ([startTime, endTime].some((value) => Number(value.slice(0, 2)) > 23 || Number(value.slice(3, 5)) > 59)) return res.status(400).json({ message: 'Enter valid times.' });
    const first = hhmmMinutes(startTime); const last = hhmmMinutes(endTime);
    if (first < 0 || last > 1440 || first >= last || (last - first) % 30 !== 0) return res.status(400).json({ message: 'The window must contain complete 30-minute appointments.' });
    const existing = await WeeklyOfficeHourPattern.find({ advisor: req.user._id, weekday }).lean();
    if (existing.some((pattern) => pattern.startTime < endTime && pattern.endTime > startTime)) return res.status(409).json({ message: 'This time overlaps another availability window on that weekday.' });
    const token = await requireCalendar(req.user);
    await getBusy(token, new Date(), new Date(Date.now() + 60000));
    const pattern = await WeeklyOfficeHourPattern.create({ advisor: req.user._id, weekday, startTime, endTime });
    await ensurePatternSlots(req.user._id, pattern);
    const slotsCreated = await OfficeHourSlot.countDocuments({ window: pattern._id, status: 'available', startAt: { $gt: new Date() } });
    res.status(201).json({ message: `Weekly availability added. Appointments are offered up to ${BOOKING_HORIZON_DAYS} days ahead.`, window: { id: pattern._id, weekday, startTime, endTime }, slotsCreated });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'That appointment window has already been added.' });
    res.status(error.status || 500).json({ message: error.status ? error.message : (error.response?.data?.error?.message || 'Unable to add appointment availability.') });
  }
};

exports.listWindows = async (req, res) => {
  const windows = await WeeklyOfficeHourPattern.find({ advisor: req.user._id }).sort({ weekday: 1, startTime: 1 }).lean();
  await Promise.all(windows.map((pattern) => ensurePatternSlots(req.user._id, pattern)));
  await recoverOrphanedClaimSlots(req.user._id);
  const slots = await OfficeHourSlot.find({ advisor: req.user._id, window: { $in: windows.map((item) => item._id) }, startAt: { $gt: new Date() } }).sort({ startAt: 1 }).lean();
  const availableSlots = slots.filter((slot) => slot.status === 'available');
  const freeIds = new Set();
  if (availableSlots.length) {
    const token = await requireCalendar(req.user);
    const busy = await getBusy(token, availableSlots[0].startAt, availableSlots[availableSlots.length - 1].endAt);
    availableSlots.filter((slot) => !isBusy(slot, busy)).forEach((slot) => freeIds.add(String(slot._id)));
  }
  res.json({ timezone: timezone(), bookingHorizonDays: BOOKING_HORIZON_DAYS, windows: windows.map((window) => ({ id: window._id, weekday: window.weekday, startTime: window.startTime, endTime: window.endTime, slots: slots.filter((slot) => String(slot.window) === String(window._id)).map((slot) => ({ id: slot._id, ...describeTime(slot.startAt, slot.endAt), status: slot.status, isFree: freeIds.has(String(slot._id)) })) })) });
};

exports.deleteWindow = async (req, res) => {
  const window = await WeeklyOfficeHourPattern.findOne({ _id: req.params.windowId, advisor: req.user._id });
  if (!window) return res.status(404).json({ message: 'Weekly availability not found.' });
  const slots = await OfficeHourSlot.find({ window: window._id, status: 'available' });
  const slotIds = slots.map((slot) => slot._id);
  const affected = await OfficeHourBooking.find({ status: 'offered', 'alternatives.slot': { $in: slotIds } }).populate('student', 'fullName');
  for (const booking of affected) {
    booking.alternatives = booking.alternatives.filter((item) => !slotIds.some((slotId) => String(slotId) === String(item.slot)));
    if (!booking.alternatives.length) { booking.status = 'rejected'; booking.activeRequest = false; }
    await booking.save();
    await notifyUser(booking.student, 'Advisor appointment alternative changed', 'An alternative appointment offered by your advisor is no longer available. Please review the request again or contact your advisor.');
    await notifyUser(req.user, 'Advisor appointment alternative removed', `An offered alternative for ${booking.student.fullName} was removed with this appointment window.`);
  }
  await OfficeHourSlot.deleteMany({ window: window._id, status: 'available' });
  await window.deleteOne();
  res.json({ message: 'Weekly availability removed. Existing requests and bookings are unchanged.' });
};

exports.createBooking = async (req, res) => {
  try {
    const topic = String(req.body?.topic || '').trim();
    if (!topic || topic.length > 1000) return res.status(400).json({ message: 'Describe what you need help with (up to 1000 characters).' });
    const student = req.user;
    await recoverStaleProcessingBookings({ student: student._id });
    const existingRequest = await OfficeHourBooking.findOne({ student: student._id, status: { $in: ['pending', 'offered', 'processing'] } }).select('_id');
    if (existingRequest) return res.status(409).json({ message: 'You already have an open advisor appointment request. Wait for it to be resolved or delete it before requesting another.' });
    if (!student.assignedAdvisorEmail) return res.status(409).json({ message: 'You do not have an assigned advisor.' });
    const advisor = await User.findOne({ email: student.assignedAdvisorEmail, role: 'advisor', isActive: true });
    if (!advisor) return res.status(404).json({ message: 'Your assigned advisor is unavailable.' });
    await recoverOrphanedClaimSlots(advisor._id);
    const range = currentAndNextWeekRange();
    const slot = await OfficeHourSlot.findOneAndUpdate({ _id: req.body.slotId, advisor: advisor._id, status: 'available', startAt: { $gte: range.startAt, $lt: range.endAt, $gt: new Date() } }, { $set: { status: 'pending' } }, { new: true });
    if (!slot) return res.status(409).json({ message: 'That appointment is no longer available. Refresh the list and choose another time.' });
    let createdBooking = null;
    try {
      const token = await requireCalendar(advisor);
      if (isBusy(slot, await getBusy(token, slot.startAt, slot.endAt))) {
        slot.status = 'available'; await slot.save();
        return res.status(409).json({ message: 'That appointment now conflicts with the advisor’s calendar. Choose another time.' });
      }
      createdBooking = await OfficeHourBooking.create({ advisor: advisor._id, student: student._id, slot: slot._id, startAt: slot.startAt, endAt: slot.endAt, topic, activeRequest: true });
      slot.booking = createdBooking._id; await slot.save();
      await notifyUser(advisor, 'New advisor appointment request', `${student.fullName} requested ${describeTime(slot.startAt, slot.endAt).date} at ${describeTime(slot.startAt, slot.endAt).startTime}. Topic: ${topic}`);
      res.status(201).json({ message: 'Appointment request sent to your advisor.', booking: presentBooking({ ...createdBooking.toObject(), advisor, student }) });
    } catch (error) {
      if (createdBooking) await OfficeHourBooking.deleteOne({ _id: createdBooking._id });
      slot.status = 'available'; slot.booking = null; await slot.save();
      throw error;
    }
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'You already have an open advisor appointment request. Wait for it to be resolved or delete it before requesting another.' });
    res.status(error.status || 502).json({ message: error.status ? error.message : 'Unable to submit your appointment request.' });
  }
};

exports.listStudentBookings = async (req, res) => {
  await recoverStaleProcessingBookings({ student: req.user._id });
  const bookings = await OfficeHourBooking.find({ student: req.user._id }).populate('advisor', 'fullName email').populate('alternatives.slot', 'startAt endAt').sort({ createdAt: -1 }).lean();
  res.json({ bookings: bookings.map(presentBooking) });
};

exports.listAdvisorBookings = async (req, res) => {
  await recoverStaleProcessingBookings({ advisor: req.user._id });
  const bookings = await OfficeHourBooking.find({ advisor: req.user._id }).populate('student', 'fullName email studentId').populate('alternatives.slot', 'startAt endAt').sort({ createdAt: -1 }).lean();
  res.json({ bookings: bookings.map(presentBooking) });
};

const createCalendarEvent = async (booking, advisor, student) => {
  const token = await requireCalendar(advisor);
  const id = eventId(`office-hours:${booking._id}`);
  const event = {
    id,
    summary: `Advisor appointment · ${student.fullName}`,
    description: `Student: ${student.fullName}\nTopic: ${booking.topic}`,
    start: { dateTime: booking.startAt.toISOString(), timeZone: timezone() },
    end: { dateTime: booking.endAt.toISOString(), timeZone: timezone() },
    attendees: [{ email: student.email, displayName: student.fullName }]
  };
  const headers = { Authorization: `Bearer ${token}` };
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${id}`;
  try {
    const { data } = await axios.patch(`${url}?sendUpdates=all`, event, { headers });
    return data.id;
  } catch (error) {
    if (error.response?.status === 403) throw Object.assign(new Error('Google Calendar denied event access. Reconnect your calendar and approve the requested permissions.'), { status: 409 });
    if (error.response?.status !== 404 && error.response?.status !== 410) throw error;
    try {
      const { data } = await axios.post('https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all', event, { headers });
      return data.id;
    } catch (insertError) {
      if (insertError.response?.status === 403) throw Object.assign(new Error('Google Calendar denied event access. Reconnect your calendar and approve the requested permissions.'), { status: 409 });
      throw insertError;
    }
  }
};

const deleteCalendarEvent = async (advisor, id) => {
  if (!id) return;
  const token = await requireCalendar(advisor);
  try {
    await axios.delete(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${id}?sendUpdates=all`, { headers: { Authorization: `Bearer ${token}` } });
  } catch (error) {
    if (![404, 410].includes(error.response?.status)) throw error;
  }
};

const recoverStaleProcessingBookings = async (scope = {}) => {
  const cutoff = new Date(Date.now() - PROCESSING_RECOVERY_MS);
  const orphanedEvents = await OfficeHourBooking.find({ ...scope, status: { $in: ['pending', 'offered', 'rejected'] }, calendarEventId: { $exists: true, $ne: '' } }).populate('advisor').limit(20);
  for (const booking of orphanedEvents) {
    try {
      await deleteCalendarEvent(booking.advisor, booking.calendarEventId);
      await OfficeHourBooking.updateOne({ _id: booking._id, status: booking.status, calendarEventId: booking.calendarEventId }, { $set: { calendarEventId: '' } });
    } catch (error) { console.error(`Unable to clean up incomplete advisor appointment event ${booking._id}:`, error.message); }
  }
  const stale = await OfficeHourBooking.find({ ...scope, status: 'processing', $or: [{ processingStartedAt: { $lt: cutoff } }, { processingStartedAt: null, updatedAt: { $lt: cutoff } }] })
    .populate('advisor').populate('student').limit(50);
  for (const candidate of stale) {
    const startedAt = candidate.processingStartedAt || null;
    const booking = await OfficeHourBooking.findOneAndUpdate(
      { _id: candidate._id, status: 'processing', processingStartedAt: startedAt },
      { $set: { processingStartedAt: new Date() } }, { new: true }
    ).populate('advisor').populate('student');
    if (!booking) continue;
    const previousStatus = booking.processingFromStatus || 'pending';
    try {
      if (previousStatus === 'accepted') {
        const calendarEventId = await createCalendarEvent(booking, booking.advisor, booking.student);
        await OfficeHourSlot.updateOne({ _id: booking.slot, advisor: booking.advisor._id }, { $set: { status: 'booked', booking: booking._id } });
        booking.calendarEventId = calendarEventId;
        booking.status = 'accepted';
        booking.activeRequest = false;
      } else {
        if (booking.calendarEventId) await deleteCalendarEvent(booking.advisor, booking.calendarEventId);
        await OfficeHourSlot.updateMany({ booking: booking._id, status: { $in: ['pending', 'booked'] }, _id: { $ne: booking.slot } }, { $set: { status: 'available', booking: null } });
        if (previousStatus === 'pending') await OfficeHourSlot.updateOne({ _id: booking.slot, advisor: booking.advisor._id }, { $set: { status: 'pending', booking: booking._id } });
        else await OfficeHourSlot.updateOne({ _id: booking.slot, booking: booking._id }, { $set: { status: 'available', booking: null } });
        booking.status = previousStatus;
        booking.activeRequest = ['pending', 'offered'].includes(previousStatus);
        booking.calendarEventId = '';
      }
      booking.processingFromStatus = null;
      booking.processingStartedAt = null;
      await booking.save();
    } catch (error) {
      console.error(`Unable to recover advisor appointment ${booking._id}:`, error.message);
      const previousStatus = booking.processingFromStatus || 'pending';
      await OfficeHourSlot.updateMany({ booking: booking._id, status: { $in: ['pending', 'booked'] }, _id: { $ne: booking.slot } }, { $set: { status: 'available', booking: null } });
      if (['accepted', 'pending'].includes(previousStatus)) await OfficeHourSlot.updateOne({ _id: booking.slot, advisor: booking.advisor._id, booking: booking._id }, { $set: { status: previousStatus === 'accepted' ? 'booked' : 'pending' } });
      if (previousStatus === 'accepted') await OfficeHourBooking.updateOne({ _id: booking._id, status: 'processing' }, { $set: { processingStartedAt: new Date() } });
      else await OfficeHourBooking.updateOne({ _id: booking._id, status: 'processing' }, { $set: { status: previousStatus, activeRequest: ['pending', 'offered'].includes(previousStatus), processingFromStatus: null, processingStartedAt: null } });
    }
  }
};

exports.decideBooking = async (req, res) => {
  await recoverStaleProcessingBookings({ advisor: req.user._id });
  const decision = req.body?.decision;
  if (!['accepted', 'rejected'].includes(decision)) return res.status(400).json({ message: 'Choose accept or reject.' });
  const reason = String(req.body?.reason || '').trim();
  const alternativeSlotIds = req.body?.alternativeSlotIds;
  if (decision === 'rejected' && (reason.length > 1000 || !Array.isArray(alternativeSlotIds) || alternativeSlotIds.length > 3 || new Set(alternativeSlotIds.map(String)).size !== alternativeSlotIds.length || (alternativeSlotIds.length === 0 && !reason))) return res.status(400).json({ message: 'Choose up to 3 alternatives. If you cannot offer any, explain your unavailability in the reason.' });
  const booking = await OfficeHourBooking.findOneAndUpdate({ _id: req.params.bookingId, advisor: req.user._id, status: 'pending' }, { $set: { status: 'processing', processingFromStatus: 'pending', processingStartedAt: new Date() } }, { new: true }).populate('student').populate('slot');
  if (!booking) return res.status(404).json({ message: 'Pending advisor appointment request not found.' });
  if (decision === 'accepted') {
    try {
      const token = await requireCalendar(req.user);
      if (isBusy(booking.slot, await getBusy(token, booking.startAt, booking.endAt))) { booking.status = 'pending'; booking.processingFromStatus = null; booking.processingStartedAt = null; await booking.save(); return res.status(409).json({ message: 'This appointment now conflicts with Google Calendar. Reject it or offer other times.' }); }
      booking.calendarEventId = eventId(`office-hours:${booking._id}`);
      await booking.save();
      const calendarEventId = await createCalendarEvent(booking, req.user, booking.student);
      booking.slot.status = 'booked'; await booking.slot.save();
      booking.status = 'accepted'; booking.calendarEventId = calendarEventId; booking.activeRequest = false; booking.processingFromStatus = null; booking.processingStartedAt = null; booking.decidedAt = new Date(); await booking.save();
      await notifyUser(booking.student, 'Advisor appointment accepted', `Your request for ${describeTime(booking.startAt, booking.endAt).date} at ${describeTime(booking.startAt, booking.endAt).startTime} was accepted.`);
      await notifyUser(req.user, 'Advisor appointment booked', `You accepted ${booking.student.fullName}’s appointment request.`);
      return res.json({ message: 'Appointment accepted and added to Google Calendar.', booking: presentBooking({ ...booking.toObject(), advisor: req.user }) });
    } catch (error) {
      let eventCleanupPending = false;
      if (booking.calendarEventId) { try { await deleteCalendarEvent(req.user, booking.calendarEventId); } catch (cleanupError) { eventCleanupPending = true; console.error('Unable to remove incomplete advisor appointment event:', cleanupError.message); } }
      await OfficeHourSlot.updateOne({ _id: booking.slot._id, booking: booking._id, status: 'booked' }, { $set: { status: 'pending' } });
      await OfficeHourBooking.updateOne({ _id: booking._id, status: 'processing' }, { $set: { status: 'pending', activeRequest: true, calendarEventId: eventCleanupPending ? booking.calendarEventId : '', processingFromStatus: null, processingStartedAt: null } });
      return res.status(error.status || 502).json({ message: error.status ? error.message : 'Unable to add the appointment to Google Calendar.' });
    }
  }
  let proposed = [];
  try {
    const patterns = await WeeklyOfficeHourPattern.find({ advisor: req.user._id }).select('_id weekday startTime endTime');
    await Promise.all(patterns.map((pattern) => ensurePatternSlots(req.user._id, pattern)));
    const candidates = await OfficeHourSlot.find({ _id: { $in: alternativeSlotIds }, advisor: req.user._id, window: { $in: patterns.map((pattern) => pattern._id) }, status: 'available', startAt: { $gt: new Date() } }).sort({ startAt: 1 }).lean();
    if (candidates.length !== alternativeSlotIds.length) throw Object.assign(new Error('One or more selected alternatives are no longer available. Refresh and choose again.'), { status: 409 });
    if (candidates.some((slot) => !isWithinRequestedWeeks(slot.startAt, booking.startAt))) throw Object.assign(new Error('Alternatives must be in the requested week or the following week.'), { status: 400 });
    if (candidates.length) {
      const token = await requireCalendar(req.user);
      const busy = await getBusy(token, candidates[0].startAt, candidates[candidates.length - 1].endAt);
      proposed = candidates.filter((slot) => !isBusy(slot, busy));
      if (proposed.length !== alternativeSlotIds.length) throw Object.assign(new Error('One or more selected alternatives conflict with Google Calendar. Refresh and choose again.'), { status: 409 });
    }
  } catch (error) { booking.status = 'pending'; booking.processingFromStatus = null; booking.processingStartedAt = null; await booking.save(); return res.status(error.status || 502).json({ message: error.message || 'Unable to check Google Calendar.' }); }
  booking.status = proposed.length ? 'offered' : 'rejected';
  booking.activeRequest = proposed.length > 0;
  booking.processingFromStatus = null;
  booking.processingStartedAt = null;
  booking.slot.status = 'available'; booking.slot.booking = null; await booking.slot.save();
  booking.rejectionReason = reason; booking.alternatives = proposed.map((slot) => ({ slot: slot._id, startAt: slot.startAt, endAt: slot.endAt })); booking.decidedAt = new Date(); await booking.save();
  const offerText = proposed.map((slot) => `${describeTime(slot.startAt, slot.endAt).date} ${describeTime(slot.startAt, slot.endAt).startTime}`).join('; ');
  await notifyUser(booking.student, proposed.length ? 'Advisor appointment alternatives offered' : 'Advisor appointment request rejected', `Your advisor could not accept the requested time.${reason ? ` Reason: ${reason}` : ''}${offerText ? ` Choose an alternative: ${offerText}.` : ''}`);
  await notifyUser(req.user, `Advisor appointment request ${proposed.length ? 'rejected with alternatives' : 'rejected'}`, `You responded to ${booking.student.fullName}’s appointment request.${offerText ? ` Alternatives: ${offerText}.` : ''}`);
  res.json({ message: proposed.length ? 'Request rejected and alternatives sent.' : 'Request rejected with your explanation.', booking: presentBooking({ ...booking.toObject(), advisor: req.user }) });
};

const removeBooking = async (booking, actor, actorSide) => {
  const recipient = await User.findById(actorSide === 'student' ? booking.advisor : booking.student);
  if (booking.calendarEventId) {
    await deleteCalendarEvent(booking.advisor, booking.calendarEventId);
  }
  const slot = await OfficeHourSlot.findById(booking.slot);
  if (slot?.booking && String(slot.booking) === String(booking._id)) {
    slot.status = 'available'; slot.booking = null; await slot.save();
  }
  const when = `${formatDate(booking.startAt)} at ${formatTime(booking.startAt)}`;
  await booking.deleteOne();
  await notifyUser(recipient, 'Advisor appointment deleted', `${actor.fullName} deleted the appointment request for ${when}.`);
  await notifyUser(actor, 'Advisor appointment deleted', `The appointment request for ${when} was deleted.`);
  return { message: 'Appointment request deleted.' };
};

exports.deleteStudentBooking = async (req, res) => {
  await recoverStaleProcessingBookings({ student: req.user._id });
  const current = await OfficeHourBooking.findOne({ _id: req.params.bookingId, student: req.user._id, status: { $in: ['pending', 'offered', 'accepted', 'rejected'] } }).select('status');
  if (!current) return res.status(404).json({ message: 'Appointment request not found or currently being updated.' });
  const previousStatus = current.status;
  const booking = await OfficeHourBooking.findOneAndUpdate({ _id: req.params.bookingId, student: req.user._id, status: previousStatus }, { $set: { status: 'processing', processingFromStatus: previousStatus, processingStartedAt: new Date() } }, { new: true }).populate('advisor').populate('student');
  if (!booking) return res.status(404).json({ message: 'Appointment request not found or currently being updated.' });
  try { res.json(await removeBooking(booking, req.user, 'student')); }
  catch (error) {
    let restorePending = false;
    if (previousStatus === 'accepted') { try { await createCalendarEvent(booking, booking.advisor, booking.student); } catch (cleanupError) { restorePending = true; console.error('Unable to restore accepted appointment event after failed deletion:', cleanupError.message); } }
    if (['accepted', 'pending'].includes(previousStatus)) await OfficeHourSlot.updateOne({ _id: booking.slot, advisor: booking.advisor._id, booking: booking._id }, { $set: { status: previousStatus === 'accepted' ? 'booked' : 'pending' } });
    await OfficeHourBooking.updateOne({ _id: booking._id, status: 'processing' }, { $set: restorePending ? { processingStartedAt: new Date(Date.now() - PROCESSING_RECOVERY_MS - 1000) } : { status: previousStatus, activeRequest: ['pending', 'offered'].includes(previousStatus), processingFromStatus: null, processingStartedAt: null } });
    res.status(error.status || 502).json({ message: error.message || 'Unable to delete this appointment.' });
  }
};

exports.deleteAdvisorBooking = async (req, res) => {
  await recoverStaleProcessingBookings({ advisor: req.user._id });
  const current = await OfficeHourBooking.findOne({ _id: req.params.bookingId, advisor: req.user._id, status: { $in: ['pending', 'offered', 'accepted', 'rejected'] } }).select('status');
  if (!current) return res.status(404).json({ message: 'Appointment request not found or currently being updated.' });
  const previousStatus = current.status;
  const booking = await OfficeHourBooking.findOneAndUpdate({ _id: req.params.bookingId, advisor: req.user._id, status: previousStatus }, { $set: { status: 'processing', processingFromStatus: previousStatus, processingStartedAt: new Date() } }, { new: true }).populate('advisor').populate('student');
  if (!booking) return res.status(404).json({ message: 'Appointment request not found or currently being updated.' });
  try { res.json(await removeBooking(booking, req.user, 'advisor')); }
  catch (error) {
    let restorePending = false;
    if (previousStatus === 'accepted') { try { await createCalendarEvent(booking, booking.advisor, booking.student); } catch (cleanupError) { restorePending = true; console.error('Unable to restore accepted appointment event after failed deletion:', cleanupError.message); } }
    if (['accepted', 'pending'].includes(previousStatus)) await OfficeHourSlot.updateOne({ _id: booking.slot, advisor: booking.advisor._id, booking: booking._id }, { $set: { status: previousStatus === 'accepted' ? 'booked' : 'pending' } });
    await OfficeHourBooking.updateOne({ _id: booking._id, status: 'processing' }, { $set: restorePending ? { processingStartedAt: new Date(Date.now() - PROCESSING_RECOVERY_MS - 1000) } : { status: previousStatus, activeRequest: ['pending', 'offered'].includes(previousStatus), processingFromStatus: null, processingStartedAt: null } });
    res.status(error.status || 502).json({ message: error.message || 'Unable to delete this appointment.' });
  }
};

exports.chooseAlternative = async (req, res) => {
  await recoverStaleProcessingBookings({ student: req.user._id });
  const booking = await OfficeHourBooking.findOneAndUpdate({ _id: req.params.bookingId, student: req.user._id, status: 'offered' }, { $set: { status: 'processing', processingFromStatus: 'offered', processingStartedAt: new Date() } }, { new: true }).populate('advisor');
  if (!booking) return res.status(404).json({ message: 'No open appointment alternatives were found.' });
  const choice = booking.alternatives.find((item) => String(item.slot) === String(req.body?.slotId));
  if (!choice) { booking.status = 'offered'; booking.processingFromStatus = null; booking.processingStartedAt = null; await booking.save(); return res.status(400).json({ message: 'Choose one of the alternatives offered by your advisor.' }); }
  const slot = await OfficeHourSlot.findOneAndUpdate({ _id: choice.slot, advisor: booking.advisor._id, status: 'available', startAt: { $gt: new Date() } }, { $set: { status: 'pending', booking: booking._id } }, { new: true });
  if (!slot) { booking.status = 'offered'; booking.processingFromStatus = null; booking.processingStartedAt = null; await booking.save(); return res.status(409).json({ message: 'That alternative is no longer available. Contact your advisor for another time.' }); }
  try {
    const token = await requireCalendar(booking.advisor);
    if (isBusy(slot, await getBusy(token, slot.startAt, slot.endAt))) { slot.status = 'available'; slot.booking = null; await slot.save(); booking.status = 'offered'; booking.processingFromStatus = null; booking.processingStartedAt = null; await booking.save(); return res.status(409).json({ message: 'That alternative now conflicts with the advisor’s calendar. Contact your advisor for another time.' }); }
    booking.calendarEventId = eventId(`office-hours:${booking._id}`); await booking.save();
    const calendarEventId = await createCalendarEvent({ ...booking.toObject(), startAt: slot.startAt, endAt: slot.endAt }, booking.advisor, req.user);
    slot.status = 'booked'; slot.booking = booking._id; await slot.save();
    booking.slot = slot._id; booking.startAt = slot.startAt; booking.endAt = slot.endAt; booking.status = 'accepted'; booking.activeRequest = false; booking.calendarEventId = calendarEventId; booking.processingFromStatus = null; booking.processingStartedAt = null; booking.decidedAt = new Date(); await booking.save();
    await notifyUser(booking.advisor, 'Advisor appointment alternative selected', `${req.user.fullName} booked your offered time on ${describeTime(slot.startAt, slot.endAt).date} at ${describeTime(slot.startAt, slot.endAt).startTime}.`);
    await notifyUser(req.user, 'Advisor appointment confirmed', `Your advisor’s alternative for ${describeTime(slot.startAt, slot.endAt).date} at ${describeTime(slot.startAt, slot.endAt).startTime} is booked.`);
    res.json({ message: 'Alternative selected and booked.', booking: presentBooking({ ...booking.toObject(), advisor: booking.advisor, student: req.user }) });
  } catch (error) {
    let eventCleanupPending = false;
    if (booking.calendarEventId) { try { await deleteCalendarEvent(booking.advisor, booking.calendarEventId); } catch (cleanupError) { eventCleanupPending = true; console.error('Unable to remove incomplete alternative appointment event:', cleanupError.message); } }
    await OfficeHourSlot.updateOne({ _id: choice.slot, status: { $in: ['pending', 'booked'] }, booking: booking._id }, { $set: { status: 'available', booking: null } });
    await OfficeHourBooking.updateOne({ _id: booking._id, status: 'processing' }, { $set: { status: 'offered', activeRequest: true, calendarEventId: eventCleanupPending ? booking.calendarEventId : '', processingFromStatus: null, processingStartedAt: null } });
    res.status(error.status || 502).json({ message: error.status ? error.message : 'Unable to add the appointment to Google Calendar.' });
  }
};
