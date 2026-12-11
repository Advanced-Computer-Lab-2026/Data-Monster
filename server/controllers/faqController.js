const FaqItem = require('../models/FaqItem');
const User = require('../models/User');
const { notifyUser } = require('../services/notifications');

const SEED = [
  ['How can I view my current weekly schedule?', 'Open My Schedule from the navigation. Your published lecture, tutorial, and lab groups appear there. Contact your coordinator if a published group looks incorrect.', 'all'],
  ['How do I know whether a course is offered this term?', 'Check the course offerings published for the active academic term. Only published offerings can be used to build or update schedules.', 'all'],
  ['What should I do if two classes overlap?', 'Send the coordinator the course codes and conflicting time slots through Service Requests so the schedule can be reviewed.', 'all'],
  ['How can I request a whole-schedule group swap?', 'Normal students can open Schedule → Schedule swap, browse eligible open requests, or post their own schedule for a swap.', 'all'],
  ['Where can I see my registered courses?', 'Open Registered Courses from the Schedule section. It lists the courses associated with your current schedule.', 'all'],
  ['How do I connect my schedule to Google Calendar?', 'Use the Google Calendar control on your schedule page to connect your account and sync your published schedule.', 'all'],
  ['How do I submit scheduling preferences?', 'Advising students can open Preferences, select available course groups in priority order, and save before the published deadline.', 'advising'],
  ['What happens after I submit my preferences?', 'Your advisor reviews the submitted preferences and prepares a schedule draft. You can follow its progress in the advising workflow.', 'advising'],
  ['How do I request a slot change?', 'Open Slot Changes, choose the affected course slot, explain your request, and submit it for advisor review.', 'advising'],
  ['How are mandatory courses handled?', 'Mandatory courses are reviewed as part of advising schedule preparation. Contact your advisor if a required course is missing or cannot be scheduled.', 'advising'],
  ['Where can I check my extra-hours request?', 'Open Service Requests to track submitted requests. When approved, payment and settlement details are available from the request.', 'advising'],
  ['How do I prepare a graduation plan?', 'Open Graduation Plan to review eligible remaining courses and submit a proposed plan to your advisor.', 'advising'],
].map(([question, answer, audience]) => ({ kind: 'article', question, answer, audience, status: 'answered' }));

async function ensureSeed() {
  if (!await FaqItem.exists({ kind: 'article' })) await FaqItem.insertMany(SEED);
}

exports.listFaq = async (req, res) => {
  try {
    await ensureSeed();
    const isStudent = ['normalStudent', 'advisingStudent'].includes(req.user.role);
    const advising = req.user.role === 'advisingStudent';
    let filter;
    if (isStudent) {
      filter = { $or: [
        { kind: 'article', ...(advising ? {} : { audience: 'all' }) },
        { kind: 'question', student: req.user._id },
        { kind: 'question', status: 'answered', audience: advising ? { $in: ['all', 'advising'] } : 'all' },
      ] };
    } else if (req.user.role === 'advisor') {
      const advisingStudents = await User.find({ role: 'advisingStudent' }).select('_id').lean();
      filter = { kind: 'question', reportedAt: { $exists: false }, student: { $in: advisingStudents.map((student) => student._id) } };
    } else {
      filter = { kind: 'question', reportedAt: { $exists: false } };
    }
    const records = await FaqItem.find(filter).sort({ kind: 1, status: 1, createdAt: -1 }).lean();
    const items = records.map((item) => ({
      ...item,
      ...(isStudent ? { isMine: String(item.student) === String(req.user._id), student: undefined } : {}),
    }));
    res.json({ items });
  } catch { res.status(500).json({ message: 'Unable to load FAQ.' }); }
};

exports.askQuestion = async (req, res) => {
  const question = String(req.body.question || '').trim();
  if (question.length < 8 || question.length > 200) return res.status(400).json({ message: 'Write a question between 8 and 200 characters.' });
  try {
    const item = await FaqItem.create({ kind: 'question', question, student: req.user._id, status: 'pending' });
    res.status(201).json({ item, message: 'Your question has been sent' });
  } catch { res.status(500).json({ message: 'Unable to submit your question.' }); }
};

exports.answerQuestion = async (req, res) => {
  const answer = String(req.body.answer || '').trim();
  if (!answer || answer.length > 5000) return res.status(400).json({ message: 'Enter an answer of up to 5000 characters.' });
  if (!['all', 'advising'].includes(req.body.audience)) return res.status(400).json({ message: 'Choose a valid student audience.' });
  try {
    const item = await FaqItem.findOneAndUpdate({ _id: req.params.id, kind: 'question' }, { answer, audience: req.body.audience, status: 'answered', answeredBy: req.user._id }, { new: true, runValidators: true }).populate('student', 'fullName email').lean();
    if (!item) return res.status(404).json({ message: 'Question not found.' });
    res.json({ item, message: 'Answer saved and shared with the selected students.' });
  } catch { res.status(500).json({ message: 'Unable to save the answer.' }); }
};

exports.deleteQuestion = async (req, res) => {
  try {
    const item = await FaqItem.findOneAndDelete({ _id: req.params.id, kind: 'question' }).lean();
    if (!item) return res.status(404).json({ message: 'Student question not found.' });
    res.json({ message: 'Student question deleted.' });
  } catch { res.status(500).json({ message: 'Unable to delete this question.' }); }
};

exports.reportQuestion = async (req, res) => {
  const reason = String(req.body.reason || '').trim();
  if (reason.length < 5 || reason.length > 250) return res.status(400).json({ message: 'Enter a reason between 5 and 250 characters.' });
  try {
    const item = await FaqItem.findOneAndUpdate(
      { _id: req.params.id, kind: 'question', status: 'pending', reportedAt: { $exists: false } },
      { $set: { reportReason: reason, reportedAt: new Date(), reportedBy: req.user._id, reportStatus: 'pending' } },
      { new: true },
    ).lean();
    if (!item) return res.status(404).json({ message: 'Only unreported pending questions can be reported.' });
    res.json({ message: 'Question reported for administrator review.' });
  } catch { res.status(500).json({ message: 'Unable to report this question.' }); }
};

exports.listFaqReports = async (_req, res) => {
  try {
    const reports = await FaqItem.find({ kind: 'question', reportedAt: { $exists: true } })
      .populate('student', 'fullName email studentId')
      .populate('reportedBy', 'fullName email')
      .sort({ reportedAt: -1 }).lean();
    res.json({ reports });
  } catch { res.status(500).json({ message: 'Unable to load FAQ reports.' }); }
};

exports.approveFaqReport = async (req, res) => {
  try {
    const report = await FaqItem.findOneAndUpdate(
      { _id: req.params.id, kind: 'question', reportedAt: { $exists: true }, reportStatus: 'pending' },
      { $set: { reportStatus: 'approved' } }, { new: true },
    ).populate('student', 'fullName email');
    if (!report) return res.status(404).json({ message: 'Pending FAQ report not found.' });
    await notifyUser(report.student, 'Disciplinary meeting requested', 'Please contact the Dean’s office to arrange a disciplinary meeting regarding a question you submitted in the FAQ section.');
    res.json({ message: 'Report approved and student notified.' });
  } catch { res.status(500).json({ message: 'Unable to approve this report.' }); }
};

exports.rejectFaqReport = async (req, res) => {
  try {
    const report = await FaqItem.findOneAndUpdate(
      { _id: req.params.id, kind: 'question', reportedAt: { $exists: true }, reportStatus: 'pending' },
      { $set: { reportStatus: 'rejected' } }, { new: true },
    );
    if (!report) return res.status(404).json({ message: 'Pending FAQ report not found.' });
    res.json({ message: 'Report rejected.' });
  } catch { res.status(500).json({ message: 'Unable to reject this report.' }); }
};

exports.seedDemoQuestions = async () => {
  try {
    const student = await User.findOne({ $or: [{ email: /^aly\.elamragy@/i }, { fullName: /aly elamragy/i }] });
    if (!student) return;
    const count = await FaqItem.countDocuments({ kind: 'question', student: student._id });
    if (count) return;
    await FaqItem.insertMany([
      { kind: 'question', question: 'Can I update my course preferences after the deadline?', answer: 'Contact your advisor as soon as possible. Changes after the deadline depend on schedule progress and available groups.', audience: 'advising', student: student._id, studentUsername: 'aly.elamragy', status: 'answered' },
      { kind: 'question', question: 'Where can I see the status of my slot-change request?', answer: 'Open Service Requests to review its current status and any advisor decision.', audience: 'advising', student: student._id, studentUsername: 'aly.elamragy', status: 'answered' },
      { kind: 'question', question: 'Can I request a different tutorial group if it conflicts with my commute?', audience: 'advising', student: student._id, studentUsername: 'aly.elamragy', status: 'pending' },
      { kind: 'question', question: 'When will my advisor publish the draft schedule for review?', audience: 'advising', student: student._id, studentUsername: 'aly.elamragy', status: 'pending' },
    ]);
  } catch (error) { console.warn('FAQ demo questions were not seeded:', error.message); }
};
