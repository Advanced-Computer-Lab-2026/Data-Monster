const mongoose = require('mongoose');
const AcademicTerm = require('../models/AcademicTerm');
const StudentSchedule = require('../models/StudentSchedule');
const User = require('../models/User');
const { recordScheduleAction } = require('../services/scheduleHistory');
const { notifyUser } = require('../services/notifications');

const findAdvisingStudent = (studentId) => User.findOne({ ...(mongoose.isValidObjectId(studentId) ? { _id: studentId } : { studentId }), role: 'advisingStudent' });

// Advisors may reopen only their assigned students; coordinators may reopen any advising student.
async function loadStudent(req, res) {
  if (!['advisor', 'coordinator'].includes(req.user.role)) { res.status(403).json({ message: 'Only an advisor or coordinator can reopen a processed schedule' }); return null; }
  const student = await findAdvisingStudent(req.params.studentId);
  if (!student) { res.status(404).json({ message: 'Advising student not found' }); return null; }
  if (req.user.role === 'advisor' && student.assignedAdvisorEmail !== req.user.email) { res.status(403).json({ message: 'Advisors may reopen schedules only for their assigned advising students' }); return null; }
  return student;
}

// Req 82: lets the advising draft screen know whether a processed schedule can be reopened.
exports.getProcessedAdvisingSchedule = async (req, res) => {
  try {
    const termId = req.query.termId;
    if (!mongoose.isValidObjectId(termId)) return res.status(400).json({ message: 'A valid termId is required' });
    const student = await loadStudent(req, res);
    if (!student) return;
    const [processed, openDraft] = await Promise.all([
      StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'advising', status: 'processed' }).sort({ updatedAt: -1 }).populate('entries.course', 'code name creditHours').lean(),
      StudentSchedule.exists({ student: student._id, term: termId, scheduleType: 'advising', status: { $ne: 'processed' } })
    ]);
    if (!processed) return res.status(404).json({ message: 'No processed advising schedule exists for this term' });
    const courses = [...new Map(processed.entries.filter((entry) => entry.course).map((entry) => [String(entry.course._id), entry.course])).values()];
    res.json({ schedule: { id: processed._id, status: processed.status, version: processed.version, processedBy: processed.reviewedBy || null, processedAt: processed.reviewedAt || processed.updatedAt, courses: courses.map((course) => ({ id: course._id, code: course.code, name: course.name, creditHours: course.creditHours })) }, canReopen: !openDraft });
  } catch (error) {
    console.error('Unable to load processed advising schedule:', error.message);
    res.status(500).json({ message: 'Unable to load the processed advising schedule' });
  }
};

// Req 82: reopening returns the processed schedule to Draft, hides it from the student and records the reason.
exports.reopenAdvisingSchedule = async (req, res) => {
  const termId = req.body?.termId;
  const reason = String(req.body?.reason || '').trim();
  if (!mongoose.isValidObjectId(termId)) return res.status(400).json({ message: 'A valid termId is required' });
  if (!reason) return res.status(400).json({ message: 'A reason is required to reopen a processed schedule' });
  if (reason.length > 1000) return res.status(400).json({ message: 'The reason must be 1000 characters or fewer' });
  try {
    const student = await loadStudent(req, res);
    if (!student) return;
    if (!await AcademicTerm.exists({ _id: termId })) return res.status(404).json({ message: 'Academic term not found' });
    const openDraft = await StudentSchedule.exists({ student: student._id, term: termId, scheduleType: 'advising', status: { $ne: 'processed' } });
    if (openDraft) return res.status(409).json({ message: 'This student already has an open advising schedule for this term. Edit that draft instead of reopening.' });
    const processed = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'advising', status: 'processed' }).sort({ updatedAt: -1 });
    if (!processed) return res.status(404).json({ message: 'No processed advising schedule exists for this term' });
    // The seats stay held: a draft keeps its teaching groups, so assignedStudentCount does not change here.
    const schedule = await StudentSchedule.findOneAndUpdate(
      { _id: processed._id, status: 'processed' },
      { $set: { status: 'draft', version: (processed.version || 1) + 1, blockingIssues: [], lastSavedBy: req.user.email, lastSavedAt: new Date() }, $unset: { reviewedBy: 1, reviewedAt: 1 } },
      { returnDocument: 'after' }
    );
    if (!schedule) return res.status(409).json({ message: 'The schedule changed while reopening. Refresh and try again.' });
    const history = await recordScheduleAction({ student, schedule, action: 'reopened', staff: req.user, reopeningReason: reason });
    await notifyUser(student, 'Schedule reopened', `Your processed schedule was reopened by your ${req.user.role} and is hidden until it is marked Ready for Student Review again. Reason: ${reason}`);
    res.json({
      message: 'Schedule reopened and returned to Draft',
      schedule: { id: schedule._id, term: schedule.term, status: schedule.status, version: schedule.version, entries: schedule.entries.length, visibleToStudent: false },
      reopening: { reason: history.reopeningReason, reopenedBy: history.staffEmail, reopenedByRole: history.staffRole, reopenedAt: history.occurredAt }
    });
  } catch (error) {
    console.error('Unable to reopen advising schedule:', error.message);
    res.status(500).json({ message: 'Unable to reopen the processed schedule' });
  }
};