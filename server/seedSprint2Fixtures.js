const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');
const AcademicTerm = require('./models/AcademicTerm');
const Course = require('./models/Course');
const StandardScheduleTemplate = require('./models/StandardScheduleTemplate');
const StudentSchedule = require('./models/StudentSchedule');
const WholeScheduleSwapRequest = require('./models/WholeScheduleSwapRequest');
const StudentActionRequest = require('./models/StudentActionRequest');
const WalletTransaction = require('./models/WalletTransaction');
const GraduationPlan = require('./models/GraduationPlan');
const ScheduleHistory = require('./models/ScheduleHistory');
const Notification = require('./models/Notification');

dotenv.config();

const accounts = {
  admin: 'sprint2.eval.admin@guc.edu.eg',
  coordinator: 'sprint2.eval.coordinator@guc.edu.eg',
  advisor1: 'sprint2.eval.advisor1@guc.edu.eg',
  advisor2: 'sprint2.eval.advisor2@guc.edu.eg',
  swap1: 'sprint2.normal.swap1@student.guc.edu.eg',
  swap2: 'sprint2.normal.swap2@student.guc.edu.eg',
  noSchedule: 'sprint2.normal.noschedule@student.guc.edu.eg',
  mandatory: 'sprint2.advising.mandatory@student.guc.edu.eg',
  bachelor: 'sprint2.advising.bachelor@student.guc.edu.eg',
  exitExam: 'sprint2.advising.exitexam@student.guc.edu.eg',
  extraHours: 'sprint2.advising.extrahours@student.guc.edu.eg'
};

const getUsers = async () => {
  const rows = await User.find({ email: { $in: Object.values(accounts) } });
  const byEmail = new Map(rows.map((row) => [row.email, row]));
  for (const [key, email] of Object.entries(accounts)) if (!byEmail.has(email)) throw new Error(`Missing Sprint 2 account: ${email}`);
  return Object.fromEntries(Object.entries(accounts).map(([key, email]) => [key, byEmail.get(email)]));
};

const courseMap = async (codes) => {
  const rows = await Course.find({ code: { $in: codes } });
  const map = new Map(rows.map((row) => [row.code, row]));
  for (const code of codes) if (!map.has(code)) throw new Error(`Missing course: ${code}`);
  return map;
};

async function scheduleFromTemplate(student, term, major, semester, group, status) {
  const template = await StandardScheduleTemplate.findOne({ major, semester, studyGroup: group, term: term._id }).lean();
  if (!template) throw new Error(`Missing ${major} semester ${semester} template for ${group}`);
  return StudentSchedule.findOneAndUpdate(
    { student: student._id, term: term._id, scheduleType: 'standard' },
    { $set: { status, version: 1, entries: template.entries, blockingIssues: [], reviewedBy: status === 'processed' ? 'sprint2.eval.advisor1@guc.edu.eg' : undefined, reviewedAt: status === 'processed' ? new Date() : undefined } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

async function actionRequest({ student, type, status, relatedId, details, extraHours, exitExam, mandatoryCourseRemoval, decidedBy }) {
  const query = { student: student._id, type, relatedId };
  const update = { $set: { student: student._id, studentId: student.studentId, type, status, relatedId, details, requestedBy: { user: student._id, name: student.fullName, email: student.email, role: 'advisor' }, ...(extraHours ? { extraHours } : {}), ...(exitExam ? { exitExam } : {}), ...(mandatoryCourseRemoval ? { mandatoryCourseRemoval } : {}), ...(decidedBy ? { ...decidedBy, decidedAt: new Date() } : {}) } };
  return StudentActionRequest.findOneAndUpdate(query, update, { upsert: true, new: true, setDefaultsOnInsert: true });
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const users = await getUsers();
  const winter = await AcademicTerm.findOne({ name: 'Winter 2027' });
  const spring = await AcademicTerm.findOne({ name: 'Spring 2027' });
  if (!winter || !spring) throw new Error('Winter 2027 and Spring 2027 terms are required. Run seed:all first.');
  const courses = await courseMap(['CSEN 102', 'MATH 103', 'CSEN 501', 'CSEN 502', 'CSEN 503', 'CSEN 605', 'AS 102', 'RPW 401']);

  const swapOne = await scheduleFromTemplate(users.swap1, winter, 'CS', 5, '5th Semester - Group 1', 'processed');
  const swapTwo = await scheduleFromTemplate(users.swap2, winter, 'CS', 5, '5th Semester - Group 2', 'processed');
  await StudentSchedule.deleteMany({ student: users.noSchedule._id });
  await StudentSchedule.findOneAndUpdate({ student: users.mandatory._id, term: winter._id, scheduleType: 'advising' }, { $set: { status: 'draft', mandatoryCourses: [courses.get('CSEN 102')._id, courses.get('MATH 103')._id], entries: [], blockingIssues: ['Mandatory failed and unattended courses require teaching groups.'], lastSavedBy: users.advisor1.email, lastSavedAt: new Date() } }, { upsert: true });
  await StudentSchedule.findOneAndUpdate({ student: users.bachelor._id, term: winter._id, scheduleType: 'advising' }, { $set: { status: 'readyForStudentReview', bachelorProjectSeason: 'Winter', additionalCoursesApprovalStatus: 'approved', entries: swapOne.entries, blockingIssues: [], reviewedBy: users.advisor1.email, reviewedAt: new Date() } }, { upsert: true });
  await scheduleFromTemplate(users.exitExam, winter, 'CS', 5, '5th Semester - Group 1', 'processed');
  await StudentSchedule.findOneAndUpdate({ student: users.extraHours._id, term: winter._id, scheduleType: 'advising' }, { $set: { status: 'draft', entries: [], blockingIssues: [], lastSavedBy: users.advisor2.email, lastSavedAt: new Date() } }, { upsert: true });

  await WholeScheduleSwapRequest.findOneAndUpdate({ requester: users.swap1._id, term: winter._id }, { $set: { requester: users.swap1._id, term: winter._id, currentGroup: '5th Semester - Group 1', desiredGroups: ['5th Semester - Group 2'], currentSchedule: swapOne.entries, subjectCodes: ['CSEN 501', 'CSEN 502', 'CSEN 503', 'CSEN 605'], status: 'Open', expiresAt: winter.wholeScheduleSwapDeadline } }, { upsert: true });
  await WholeScheduleSwapRequest.findOneAndUpdate({ requester: users.swap2._id, term: winter._id }, { $set: { requester: users.swap2._id, term: winter._id, currentGroup: '5th Semester - Group 2', desiredGroups: ['5th Semester - Group 1'], currentSchedule: swapTwo.entries, subjectCodes: ['CSEN 501', 'CSEN 502', 'CSEN 503', 'CSEN 605'], status: 'Completed', completedBy: users.swap1._id, completedGroup: '5th Semester - Group 1', completedAt: new Date('2026-11-10') , expiresAt: winter.wholeScheduleSwapDeadline } }, { upsert: true });

  const decide = (user, role, name, email) => ({ decidedByName: name, decidedByEmail: email, decidedByRole: role });
  await actionRequest({ student: users.mandatory, type: 'mandatoryCourseRemoval', status: 'requiresAction', relatedId: 'SPRINT2-MANDATORY-OPEN', details: 'Request removal after a documented failed and unattended attempt.', mandatoryCourseRemoval: { course: courses.get('CSEN 102')._id, courseCode: 'CSEN 102', reasonType: 'firstMakeup' } });
  await actionRequest({ student: users.mandatory, type: 'mandatoryCourseRemoval', status: 'approved', relatedId: 'SPRINT2-MANDATORY-APPROVED', details: 'Resolved mandatory-course removal example.', mandatoryCourseRemoval: { course: courses.get('MATH 103')._id, courseCode: 'MATH 103', reasonType: 'secondMakeup' }, decidedBy: decide(users.coordinator, 'coordinator', users.coordinator.fullName, users.coordinator.email) });
  await actionRequest({ student: users.exitExam, type: 'exitExam', status: 'requiresAction', relatedId: 'CSEN 102', details: 'Course is not offered before graduation.', exitExam: { course: courses.get('CSEN 102')._id, courseCode: 'CSEN 102', reasonType: 'courseNotOffered' } });
  const extraCourses = [{ course: courses.get('CSEN 501')._id, courseCode: 'CSEN 501', creditHours: 1, pricePerHour: 300 }];
  await actionRequest({ student: users.extraHours, type: 'extraHours', status: 'requiresAction', relatedId: 'SPRINT2-EXTRA-PENDING', details: 'Pending extra-hours approval.', extraHours: { requestedAmount: 1, courses: extraCourses, paymentStatus: 'Awaiting Payment Choice' } });
  await actionRequest({ student: users.extraHours, type: 'extraHours', status: 'settled', relatedId: 'SPRINT2-EXTRA-PAID', details: 'Paid extra-hours example.', extraHours: { requestedAmount: 1, amount: 300, approvedHours: 1, totalCost: 300, courses: extraCourses, paymentStatus: 'Paid', settlementOption: 'wallet', transactionReference: 'SPRINT2-WALLET-PAID', confirmationDate: new Date() }, decidedBy: decide(users.coordinator, 'coordinator', users.coordinator.fullName, users.coordinator.email) });
  await actionRequest({ student: users.extraHours, type: 'extraHours', status: 'approved', relatedId: 'SPRINT2-EXTRA-DEFERRED', details: 'Deferred payment example.', extraHours: { requestedAmount: 1, amount: 300, approvedHours: 1, totalCost: 300, courses: extraCourses, paymentStatus: 'Deferred to Next Installment', settlementOption: 'deferred', deferredChargeReference: 'SPRINT2-DEFERRED-001', nextInstallment: 'Spring 2027' }, decidedBy: decide(users.coordinator, 'coordinator', users.coordinator.fullName, users.coordinator.email) });
  await actionRequest({ student: users.extraHours, type: 'extraHours', status: 'rejected', relatedId: 'SPRINT2-EXTRA-REJECTED', details: 'Rejected extra-hours example.', extraHours: { requestedAmount: 2, courses: extraCourses, paymentStatus: 'Failed' }, decidedBy: decide(users.coordinator, 'coordinator', users.coordinator.fullName, users.coordinator.email) });

  await WalletTransaction.findOneAndUpdate({ user: users.extraHours._id, relatedId: 'SPRINT2-WALLET-PAID' }, { $set: { user: users.extraHours._id, type: 'payment', amount: 300, relatedType: 'request', description: 'Sprint 2 paid extra-hours fixture', balanceAfter: 700 } }, { upsert: true });
  await WalletTransaction.findOneAndUpdate({ user: users.extraHours._id, relatedId: 'SPRINT2-WALLET-REFUND' }, { $set: { user: users.extraHours._id, type: 'refund', amount: 300, relatedType: 'request', description: 'Sprint 2 refund fixture', balanceAfter: 1000 } }, { upsert: true });

  const planAssignments = [{ course: courses.get('CSEN 501')._id, term: winter._id }, { course: courses.get('CSEN 502')._id, term: spring._id }];
  for (const [student, status, extras = {}] of [[users.mandatory, 'draft'], [users.bachelor, 'submitted', { submittedBy: users.advisor1._id, submittedAt: new Date('2026-11-01') }], [users.exitExam, 'accepted', { submittedBy: users.advisor2._id, submittedAt: new Date('2026-10-20'), decidedBy: users.coordinator._id, decidedAt: new Date('2026-11-01'), decisionNote: 'Approved Sprint 2 example.' }]]) await GraduationPlan.findOneAndUpdate({ student: student._id }, { $set: { student: student._id, createdBy: users.advisor1._id, updatedBy: users.coordinator._id, status, assignments: planAssignments, waivedCourseCodes: [], allowedCreditHours: 30, ...extras } }, { upsert: true });

  const processedSchedules = [[swapOne, users.swap1], [swapTwo, users.swap2]];
  for (const [schedule, student] of processedSchedules) await ScheduleHistory.findOneAndUpdate({ student: schedule.student, action: 'processed', scheduleVersion: schedule.version }, { $set: { student: schedule.student, studentId: student.studentId, action: 'processed', scheduleVersion: schedule.version, staffName: users.advisor1.fullName, staffEmail: users.advisor1.email, staffRole: 'advisor', occurredAt: new Date() } }, { upsert: true });
  for (const user of Object.values(users)) await Notification.findOneAndUpdate({ user: user._id, dedupeKey: 'sprint2-fixture-overview' }, { $set: { user: user._id, title: 'Sprint 2 demonstration data ready', message: 'Prepared demonstration records are available for this account.', isRead: false, dedupeKey: 'sprint2-fixture-overview' } }, { upsert: true });
  console.log('Sprint 2 schedules, requests, payments, plans, history and notifications upserted for the evaluation accounts.');
}

main().catch((error) => { console.error('Sprint 2 fixture seeding failed:', error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
