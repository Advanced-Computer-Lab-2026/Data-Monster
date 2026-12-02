const { spawnSync } = require('child_process');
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
  'yosef.abdelrahman@student.guc.edu.eg',
  'mostafa.elibrashi@student.guc.edu.eg',
  'zeyad.abdelhamid@student.guc.edu.eg',
  'essam.ghaleb@student.guc.edu.eg',
  'aly.elamragy@student.guc.edu.eg',
  'mark.ket@student.guc.edu.eg',
  'mohamed.elsegeeny@student.guc.edu.eg',
  'omar.fakhry@student.guc.edu.eg'
];

async function main() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const users = await User.find({ email: { $in: emails } }).select('_id email');
  const ids = users.map((user) => user._id);
  const staffEmails = emails.filter((email) => email.includes('.abdelrahman') || email.includes('.elibrashi'));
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
  await mongoose.disconnect();
  console.log('Removed evaluation-only records:', results);
  const result = spawnSync(process.execPath, ['seedAll.js'], { stdio: 'inherit' });
  process.exitCode = result.status || 0;
}

main().catch((error) => { console.error('Normal-account reset failed:', error.message); process.exitCode = 1; }).finally(() => mongoose.connection.readyState && mongoose.disconnect());
