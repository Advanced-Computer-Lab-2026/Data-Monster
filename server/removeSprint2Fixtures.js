const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');
const StudentSchedule = require('./models/StudentSchedule');
const WholeScheduleSwapRequest = require('./models/WholeScheduleSwapRequest');
const StudentActionRequest = require('./models/StudentActionRequest');
const WalletTransaction = require('./models/WalletTransaction');
const GraduationPlan = require('./models/GraduationPlan');
const ScheduleHistory = require('./models/ScheduleHistory');
const Notification = require('./models/Notification');
const SchedulingPreference = require('./models/SchedulingPreference');
const AdvisorAssignment = require('./models/AdvisorAssignment');
const AdvisorRosterEvent = require('./models/AdvisorRosterEvent');

dotenv.config();

const emails = [
  'sprint2.eval.admin@guc.edu.eg',
  'sprint2.eval.coordinator@guc.edu.eg',
  'sprint2.eval.advisor1@guc.edu.eg',
  'sprint2.eval.advisor2@guc.edu.eg',
  'sprint2.normal.swap1@student.guc.edu.eg',
  'sprint2.normal.swap2@student.guc.edu.eg',
  'sprint2.normal.noschedule@student.guc.edu.eg',
  'sprint2.advising.mandatory@student.guc.edu.eg',
  'sprint2.advising.bachelor@student.guc.edu.eg',
  'sprint2.advising.exitexam@student.guc.edu.eg',
  'sprint2.advising.extrahours@student.guc.edu.eg'
];

async function main() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const users = await User.find({ email: { $in: emails } }).select('_id email');
  const ids = users.map((user) => user._id);
  const staffEmails = emails.filter((email) => email.includes('.eval.'));

  const results = {};
  results.schedules = (await StudentSchedule.deleteMany({ student: { $in: ids } })).deletedCount;
  results.swapRequests = (await WholeScheduleSwapRequest.deleteMany({ $or: [{ requester: { $in: ids } }, { completedBy: { $in: ids } }] })).deletedCount;
  results.actionRequests = (await StudentActionRequest.deleteMany({ $or: [{ student: { $in: ids } }, { 'requestedBy.user': { $in: ids } }] })).deletedCount;
  results.walletTransactions = (await WalletTransaction.deleteMany({ user: { $in: ids } })).deletedCount;
  results.graduationPlans = (await GraduationPlan.deleteMany({ $or: [{ student: { $in: ids } }, { createdBy: { $in: ids } }, { updatedBy: { $in: ids } }, { submittedBy: { $in: ids } }, { decidedBy: { $in: ids } }] })).deletedCount;
  results.scheduleHistory = (await ScheduleHistory.deleteMany({ $or: [{ student: { $in: ids } }, { staffEmail: { $in: staffEmails } }] })).deletedCount;
  results.notifications = (await Notification.deleteMany({ user: { $in: ids } })).deletedCount;
  results.preferences = (await SchedulingPreference.deleteMany({ student: { $in: ids } })).deletedCount;
  results.advisorAssignments = (await AdvisorAssignment.deleteMany({ $or: [{ student: { $in: ids } }, { advisorEmail: { $in: staffEmails } }] })).deletedCount;
  results.advisorRosterEvents = (await AdvisorRosterEvent.deleteMany({ $or: [{ advisor: { $in: ids } }, { advisorEmail: { $in: staffEmails } }] })).deletedCount;
  results.users = (await User.deleteMany({ _id: { $in: ids } })).deletedCount;

  console.log(`Removed ${results.users} Sprint 2 accounts and related records:`, results);
}

main().catch((error) => { console.error('Sprint 2 fixture removal failed:', error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
