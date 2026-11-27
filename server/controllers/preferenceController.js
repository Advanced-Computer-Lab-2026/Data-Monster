const mongoose = require('mongoose');
const AcademicTerm = require('../models/AcademicTerm');
const SchedulingPreference = require('../models/SchedulingPreference');
const User = require('../models/User');
const { DAYS, KINDS } = SchedulingPreference;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ITEMS = 30;

// The deadline date is treated as open through the end of that day (UTC).
const deadlineEnd = (term) => new Date(new Date(term.advisingDeadline).getTime() + DAY_MS - 1);
const isOpen = (term) => new Date() <= deadlineEnd(term);
const bad = (message) => Object.assign(new Error(message), { status: 400 });

// Validates and normalises ranked preferences. Order of `priority` (or array order when
// absent) decides rank; ranks are renumbered 1..n.
function normaliseItems(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw bad('items must be a list of preferences');
  if (raw.length > MAX_ITEMS) throw bad(`You can submit at most ${MAX_ITEMS} preferences`);

  const seen = new Set();
  const cleaned = [];
  raw.forEach((item, index) => {
    if (!item || !KINDS.includes(item.kind)) throw bad(`Preference ${index + 1} has an unknown type`);
    const entry = { kind: item.kind, _order: Number.isFinite(Number(item.priority)) ? Number(item.priority) : index + 1, _index: index };
    if (['preferredDay', 'avoidedDay', 'dayOff'].includes(item.kind)) {
      if (!DAYS.includes(item.day)) throw bad(`Preference ${index + 1} needs a valid day`);
      entry.day = item.day;
    } else if (['preferredTime', 'avoidedTime'].includes(item.kind)) {
      if (!TIME.test(item.startTime || '') || !TIME.test(item.endTime || '')) throw bad(`Preference ${index + 1} needs start and end times as HH:MM`);
      if (item.startTime >= item.endTime) throw bad(`Preference ${index + 1}: end time must be later than start time`);
      entry.startTime = item.startTime; entry.endTime = item.endTime;
      if (item.day) { if (!DAYS.includes(item.day)) throw bad(`Preference ${index + 1} has an invalid day`); entry.day = item.day; }
    } else {
      const group = String(item.group || '').trim();
      if (!group) throw bad(`Preference ${index + 1} needs a group`);
      if (group.length > 50) throw bad(`Preference ${index + 1}: group is too long`);
      entry.group = group;
    }
    const key = [entry.kind, entry.day, entry.startTime, entry.endTime, entry.group?.toLowerCase()].join('|');
    if (seen.has(key)) return; // ignore exact duplicates
    seen.add(key);
    cleaned.push(entry);
  });

  // A day cannot be both wanted and unwanted.
  const wanted = new Set(cleaned.filter((e) => e.kind === 'preferredDay').map((e) => e.day));
  for (const e of cleaned.filter((x) => ['avoidedDay', 'dayOff'].includes(x.kind))) {
    if (wanted.has(e.day)) throw bad(`${e.day} cannot be both a preferred day and an avoided day / day off`);
  }

  return cleaned
    .sort((a, b) => a._order - b._order || a._index - b._index)
    .map(({ _order, _index, ...rest }, i) => ({ ...rest, priority: i + 1 }));
}

const presentPreference = (doc) => doc && ({
  items: [...doc.items].sort((a, b) => a.priority - b.priority).map((i) => ({ kind: i.kind, day: i.day, startTime: i.startTime, endTime: i.endTime, group: i.group, priority: i.priority })),
  note: doc.note || '',
  submittedAt: doc.createdAt,
  lastUpdatedAt: doc.updatedAt
});

const presentTerm = (term) => ({ id: term._id, name: term.name, academicYear: term.academicYear, season: term.season, advisingDeadline: term.advisingDeadline, isOpen: isOpen(term) });

function handleError(res, error, fallback) {
  if (error.status) return res.status(error.status).json({ message: error.message });
  if (error.name === 'ValidationError' || error.name === 'CastError') return res.status(400).json({ message: error.message });
  console.error(fallback, error.message);
  return res.status(500).json({ message: fallback });
}

async function resolveTerm(termId) {
  if (termId) {
    if (!mongoose.isValidObjectId(termId)) throw bad('A valid termId is required');
    const term = await AcademicTerm.findById(termId).lean();
    if (!term) throw Object.assign(new Error('Academic term was not found'), { status: 404 });
    return term;
  }
  const latest = await AcademicTerm.findOne({}).sort({ advisingDeadline: -1 }).lean();
  if (!latest) throw Object.assign(new Error('No academic terms exist yet'), { status: 404 });
  return latest;
}

exports.listTerms = async (_req, res) => {
  try {
    const terms = await AcademicTerm.find({}).sort({ advisingDeadline: -1 }).lean();
    res.json({ terms: terms.map(presentTerm) });
  } catch (error) { handleError(res, error, 'Unable to load academic terms'); }
};

// Req 57 - student reads their own preferences
exports.getMyPreferences = async (req, res) => {
  try {
    const term = await resolveTerm(req.query.termId);
    const doc = await SchedulingPreference.findOne({ student: req.user._id, term: term._id }).lean();
    res.json({ term: presentTerm(term), submitted: Boolean(doc), preferences: presentPreference(doc) });
  } catch (error) { handleError(res, error, 'Unable to load your preferences'); }
};

// Req 57 - student submits or updates preferences before the advising deadline
exports.saveMyPreferences = async (req, res) => {
  try {
    const { termId, note } = req.body;
    if (!mongoose.isValidObjectId(termId)) throw bad('A valid termId is required');
    const term = await AcademicTerm.findById(termId).lean();
    if (!term) throw Object.assign(new Error('Academic term was not found'), { status: 404 });
    if (!isOpen(term)) throw Object.assign(new Error('The advising deadline for this term has passed, so preferences can no longer be changed'), { status: 403 });
    if (note !== undefined && String(note).length > 500) throw bad('The note must be 500 characters or fewer');

    const items = normaliseItems(req.body.items);
    if (items.length === 0) {
      const existing = await SchedulingPreference.findOne({ student: req.user._id, term: term._id }).select('items').lean();
      if (existing?.items?.length) throw bad('Keep at least one preference in your list');
    }
    const doc = await SchedulingPreference.findOneAndUpdate(
      { student: req.user._id, term: term._id },
      { $set: { items, note: String(note || '').trim() } },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
    ).lean();
    res.json({ message: 'Your scheduling preferences were saved. They are requests only and are not guaranteed.', term: presentTerm(term), submitted: true, preferences: presentPreference(doc) });
  } catch (error) { handleError(res, error, 'Unable to save your preferences'); }
};

// Req 58 - advisor / coordinator reads a student's latest preferences while drafting
exports.getStudentPreferences = async (req, res) => {
  try {
    const { studentId } = req.params;
    const filter = mongoose.isValidObjectId(studentId) ? { _id: studentId } : { studentId };
    const student = await User.findOne({ ...filter, role: 'advisingStudent' }).lean();
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (req.user.role === 'advisor' && student.assignedAdvisorEmail !== req.user.email) {
      return res.status(403).json({ message: 'Advisors may view preferences only for their assigned advising students' });
    }
    const term = await resolveTerm(req.query.termId);
    const doc = await SchedulingPreference.findOne({ student: student._id, term: term._id }).lean();
    res.json({
      student: { id: student._id, studentId: student.studentId, fullName: student.fullName },
      term: presentTerm(term),
      submitted: Boolean(doc),
      preferences: presentPreference(doc),
      message: doc
        ? 'Satisfy these where feasible, but every academic and scheduling rule must still be respected.'
        : 'This student has not submitted preferences. You can still create a schedule for them.'
    });
  } catch (error) { handleError(res, error, 'Unable to load the student preferences'); }
};
