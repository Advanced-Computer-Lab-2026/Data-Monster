const User = require('../models/User');
const AcademicTerm = require('../models/AcademicTerm');
const StudentSchedule = require('../models/StudentSchedule');
const { notifyUserOnce } = require('./notifications');

const REMINDER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

const sendDueReminders = async () => {
  const now = new Date();
  const upperBound = new Date(now.getTime() + REMINDER_WINDOW_MS);
  const terms = await AcademicTerm.find({ advisingDeadline: { $gt: now, $lte: upperBound } }).select('_id name advisingDeadline').lean();
  for (const term of terms) {
    const schedules = await StudentSchedule.find({ term: term._id, scheduleType: 'advising', status: { $ne: 'processed' } })
      .populate('student', 'fullName studentId email assignedAdvisorEmail role')
      .lean();
    const open = schedules.filter((schedule) => schedule.student?.role === 'advisingStudent' && schedule.student.assignedAdvisorEmail);
    if (!open.length) continue;

    const advisorEmails = [...new Set(open.map((schedule) => schedule.student.assignedAdvisorEmail))];
    const advisors = await User.find({ role: 'advisor', isActive: true, email: { $in: advisorEmails } }).select('_id email').lean();
    for (const advisor of advisors) {
      const students = new Map(open.filter((schedule) => schedule.student.assignedAdvisorEmail === advisor.email).map((schedule) => [String(schedule.student._id), schedule.student]));
      await Promise.all([...students.values()].map((student) => notifyUserOnce(
        advisor,
        'Advising deadline reminder',
        `${student.fullName} (${student.studentId}) still has an open advising schedule for ${term.name}. The advising deadline is ${term.advisingDeadline.toLocaleDateString()}.`,
        `req121:${term._id}:${student._id}:advisor`
      )));
    }

    const coordinators = await User.find({ role: 'coordinator', isActive: true }).select('_id').lean();
    const students = new Map(open.map((schedule) => [String(schedule.student._id), schedule.student]));
    await Promise.all(coordinators.flatMap((coordinator) => [...students.values()].map((student) => notifyUserOnce(
      coordinator,
      'Advising deadline reminder',
      `${student.fullName} (${student.studentId}) still has an open advising schedule assigned to an advisor for ${term.name}. The advising deadline is ${term.advisingDeadline.toLocaleDateString()}.`,
      `req121:${term._id}:${student._id}:coordinator`
    ))));
  }
};

exports.startAdvisingDeadlineReminders = () => {
  const run = () => sendDueReminders().catch((error) => console.error('Unable to send advising deadline reminders:', error.message));
  void run();
  return setInterval(run, CHECK_INTERVAL_MS);
};
