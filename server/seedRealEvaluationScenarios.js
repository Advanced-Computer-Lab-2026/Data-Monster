const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');
const AcademicTerm = require('./models/AcademicTerm');
const Course = require('./models/Course');
const CurriculumRequirement = require('./models/CurriculumRequirement');
const StandardScheduleTemplate = require('./models/StandardScheduleTemplate');
const StudentSchedule = require('./models/StudentSchedule');
const WholeScheduleSwapRequest = require('./models/WholeScheduleSwapRequest');
const StudentActionRequest = require('./models/StudentActionRequest');
const WalletTransaction = require('./models/WalletTransaction');
const GraduationPlan = require('./models/GraduationPlan');
const ScheduleHistory = require('./models/ScheduleHistory');
const Notification = require('./models/Notification');

dotenv.config();

const accountEmails = {
  admin: 'essam.ghaleb@student.guc.edu.eg',
  coordinator: 'mohamed.elsegeeny@student.guc.edu.eg',
  advisor1: 'yosef.abdelrahman@student.guc.edu.eg',
  advisor2: 'mostafa.elibrashi@student.guc.edu.eg',
  normalOne: 'aly.elamragy@student.guc.edu.eg',
  normalTwo: 'omar.fakhry@student.guc.edu.eg',
  advisingOne: 'zeyad.abdelhamid@student.guc.edu.eg',
  advisingTwo: 'mark.ket@student.guc.edu.eg'
};

async function findAccounts() {
  const rows = await User.find({ email: { $in: Object.values(accountEmails) } });
  const byEmail = new Map(rows.map((row) => [row.email, row]));
  return Object.fromEntries(Object.entries(accountEmails).map(([key, email]) => {
    const user = byEmail.get(email);
    if (!user) throw new Error(`Missing existing account: ${email}`);
    return [key, user];
  }));
}

async function findCourses(codes) {
  const rows = await Course.find({ code: { $in: codes } });
  const map = new Map(rows.map((row) => [row.code, row]));
  for (const code of codes) if (!map.has(code)) throw new Error(`Missing course: ${code}`);
  return map;
}

async function templateSchedule(student, term, group) {
  const template = await StandardScheduleTemplate.findOne({ major: 'CS', semester: 5, studyGroup: group, term: term._id }).lean();
  if (!template) throw new Error(`Missing schedule template: ${group}`);
  return StudentSchedule.findOneAndUpdate(
    { student: student._id, term: term._id, scheduleType: 'standard' },
    { $set: { status: 'processed', version: 1, entries: template.entries, blockingIssues: [], reviewedBy: 'yosef.abdelrahman@student.guc.edu.eg', reviewedAt: new Date() } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

async function action({ student, type, relatedId, status = 'requiresAction', details, fields = {}, decision }) {
  const update = { student: student._id, studentId: student.studentId, type, relatedId, status, details, requestedBy: { user: student._id, name: student.fullName, email: student.email, role: 'advisor' }, ...fields };
  if (decision) Object.assign(update, { ...decision, decidedAt: new Date() });
  return StudentActionRequest.findOneAndUpdate({ student: student._id, type, relatedId }, { $set: update }, { upsert: true, new: true, setDefaultsOnInsert: true });
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const users = await findAccounts();
  const winter = await AcademicTerm.findOne({ name: 'Winter 2027' });
  const spring = await AcademicTerm.findOne({ name: 'Spring 2027' });
  if (!winter || !spring) throw new Error('Winter 2027 and Spring 2027 are required. Run npm run seed:all first.');
  const courses = await findCourses(['CSEN 102', 'MATH 103', 'CSEN 501', 'CSEN 502', 'AS 102', 'RPW 401']);
  const requiredRows = await CurriculumRequirement.find({ major: { $in: [users.advisingTwo.major, 'ALL'] }, semester: { $lte: 6 }, kind: 'course', courseCode: { $exists: true, $ne: '' }, appliesTo: { $in: ['all', 'advisingStudent'] } }).select('courseCode').lean();
  const eligibleTranscript = [...new Set([...requiredRows.map((row) => String(row.courseCode).trim().toUpperCase()), 'AS 102', 'RPW 401'])].map((courseCode, index) => ({ courseCode, grade: '3.0', semesterTaken: Math.min(6, Math.floor(index / 6) + 1), academicYear: '2024/2025', season: index % 2 ? 'Spring' : 'Winter', attempt: 'regular', status: 'completed' }));
  const groupOne = await templateSchedule(users.normalOne, winter, '5th Semester - Group 1');
  const groupTwo = await templateSchedule(users.normalTwo, winter, '5th Semester - Group 2');

  await WholeScheduleSwapRequest.findOneAndUpdate({ requester: users.normalOne._id, term: winter._id }, { $set: { requester: users.normalOne._id, term: winter._id, currentGroup: '5th Semester - Group 1', desiredGroups: ['5th Semester - Group 2'], currentSchedule: groupOne.entries, subjectCodes: ['CSEN 501', 'CSEN 502'], status: 'Open', expiresAt: winter.wholeScheduleSwapDeadline } }, { upsert: true });
  await WholeScheduleSwapRequest.findOneAndUpdate({ requester: users.normalTwo._id, term: winter._id }, { $set: { requester: users.normalTwo._id, term: winter._id, currentGroup: '5th Semester - Group 2', desiredGroups: ['5th Semester - Group 1'], currentSchedule: groupTwo.entries, subjectCodes: ['CSEN 501', 'CSEN 502'], status: 'Completed', completedBy: users.normalOne._id, completedGroup: '5th Semester - Group 1', completedAt: new Date(), expiresAt: winter.wholeScheduleSwapDeadline } }, { upsert: true });

  await User.updateOne({ _id: users.advisingOne._id }, { $set: { academicStanding: 'Probation', workflowStatus: 'Draft', scheduleStatus: 'Draft', advisingReason: 'Mandatory and failed-course review', assignedAdvisorEmail: users.advisor1.email } });
  await User.updateOne({ _id: users.advisingTwo._id }, { $set: { currentSemester: 8, workflowStatus: 'Pending Approval', scheduleStatus: 'Pending Approval', advisingReason: 'Graduation and extra-hours review', assignedAdvisorEmail: users.advisor2.email, transcript: eligibleTranscript } });
  await User.updateOne({ _id: users.advisingOne._id }, { $set: { transcript: [{ courseCode: 'CSEN 102', grade: 'F', semesterTaken: 2, academicYear: '2024/2025', season: 'Spring', attempt: 'regular', status: 'completed' }, { courseCode: 'MATH 103', grade: 'U', semesterTaken: 3, academicYear: '2024/2025', season: 'Winter', attempt: 'regular', status: 'unattended' }] } });

  await StudentSchedule.findOneAndUpdate({ student: users.advisingOne._id, term: winter._id, scheduleType: 'advising' }, { $set: { status: 'draft', mandatoryCourses: [courses.get('CSEN 102')._id, courses.get('MATH 103')._id], entries: [], blockingIssues: ['Mandatory failed and unattended courses require teaching groups.'], lastSavedBy: users.advisor1.email, lastSavedAt: new Date() } }, { upsert: true });
  await StudentSchedule.findOneAndUpdate({ student: users.advisingTwo._id, term: winter._id, scheduleType: 'advising' }, { $set: { status: 'readyForStudentReview', bachelorProjectSeason: 'Winter', additionalCoursesApprovalStatus: 'approved', entries: groupTwo.entries, blockingIssues: [], reviewedBy: users.advisor2.email, reviewedAt: new Date() } }, { upsert: true });

  const decision = { decidedByName: users.coordinator.fullName, decidedByEmail: users.coordinator.email, decidedByRole: 'coordinator' };
  await action({ student: users.advisingOne, type: 'mandatoryCourseRemoval', relatedId: 'REAL-MANDATORY-OPEN', details: 'Request removal after a failed and unattended attempt.', fields: { mandatoryCourseRemoval: { course: courses.get('CSEN 102')._id, courseCode: 'CSEN 102', reasonType: 'firstMakeup' } } });
  await action({ student: users.advisingOne, type: 'mandatoryCourseRemoval', relatedId: 'REAL-MANDATORY-APPROVED', status: 'approved', details: 'Approved mandatory-course removal example.', fields: { mandatoryCourseRemoval: { course: courses.get('MATH 103')._id, courseCode: 'MATH 103', reasonType: 'secondMakeup' } }, decision });
  await action({ student: users.advisingOne, type: 'slotChange', relatedId: 'REAL-SLOT-CHANGE', details: 'Requested a different published teaching slot.', fields: {} });
  await action({ student: users.advisingTwo, type: 'exitExam', relatedId: 'CSEN 102', details: 'Course is not offered before graduation.', fields: { exitExam: { course: courses.get('CSEN 102')._id, courseCode: 'CSEN 102', reasonType: 'courseNotOffered' } } });
  const extraCourses = [{ course: courses.get('CSEN 501')._id, courseCode: 'CSEN 501', creditHours: 1, pricePerHour: 300 }];
  await action({ student: users.advisingTwo, type: 'extraHours', relatedId: 'REAL-EXTRA-PENDING', details: 'Pending extra-hours approval.', fields: { extraHours: { requestedAmount: 1, courses: extraCourses, paymentStatus: 'Awaiting Payment Choice' } } });
  await action({ student: users.advisingTwo, type: 'extraHours', relatedId: 'REAL-EXTRA-PAID', status: 'settled', details: 'Paid extra-hours example.', fields: { extraHours: { requestedAmount: 1, amount: 300, approvedHours: 1, totalCost: 300, courses: extraCourses, paymentStatus: 'Paid', settlementOption: 'wallet', transactionReference: 'REAL-WALLET-PAID', confirmationDate: new Date() } }, decision });
  await action({ student: users.advisingTwo, type: 'extraHours', relatedId: 'REAL-EXTRA-DEFERRED', status: 'approved', details: 'Deferred payment example.', fields: { extraHours: { requestedAmount: 1, amount: 300, approvedHours: 1, totalCost: 300, courses: extraCourses, paymentStatus: 'Deferred to Next Installment', settlementOption: 'deferred', deferredChargeReference: 'REAL-DEFERRED-001', nextInstallment: 'Spring 2027' } }, decision });
  await action({ student: users.advisingTwo, type: 'financialReversal', relatedId: 'REAL-REFUND-REQUEST', details: 'Refund example for a settled extra-hours charge.', fields: {} });
  await action({ student: users.advisingTwo, type: 'deferredCharge', relatedId: 'REAL-DEFERRED-CANCEL', status: 'rejected', details: 'Cancelled deferred charge example.', fields: {} , decision });

  await WalletTransaction.findOneAndUpdate({ user: users.advisingTwo._id, relatedId: 'REAL-WALLET-PAID' }, { $set: { user: users.advisingTwo._id, type: 'payment', amount: 300, relatedType: 'request', description: 'Paid extra-hours charge', balanceAfter: 700 } }, { upsert: true });
  await WalletTransaction.findOneAndUpdate({ user: users.advisingTwo._id, relatedId: 'REAL-WALLET-REFUND' }, { $set: { user: users.advisingTwo._id, type: 'refund', amount: 300, relatedType: 'request', description: 'Refunded extra-hours charge', balanceAfter: 1000 } }, { upsert: true });

  const assignments = [{ course: courses.get('CSEN 501')._id, term: winter._id }, { course: courses.get('CSEN 502')._id, term: spring._id }];
  await GraduationPlan.findOneAndUpdate({ student: users.advisingOne._id }, { $set: { student: users.advisingOne._id, createdBy: users.advisor1._id, updatedBy: users.advisor1._id, status: 'draft', assignments, waivedCourseCodes: [], allowedCreditHours: 30 } }, { upsert: true });
  await GraduationPlan.findOneAndUpdate({ student: users.advisingTwo._id }, { $set: { student: users.advisingTwo._id, createdBy: users.advisor2._id, updatedBy: users.coordinator._id, status: 'accepted', assignments, waivedCourseCodes: [], allowedCreditHours: 30, submittedBy: users.advisor2._id, submittedAt: new Date('2026-11-01'), decidedBy: users.coordinator._id, decidedAt: new Date('2026-11-02'), decisionNote: 'Approved for demonstration.' } }, { upsert: true });

  for (const [schedule, student] of [[groupOne, users.normalOne], [groupTwo, users.normalTwo]]) await ScheduleHistory.findOneAndUpdate({ student: student._id, action: 'processed', scheduleVersion: schedule.version }, { $set: { student: student._id, studentId: student.studentId, action: 'processed', scheduleVersion: schedule.version, staffName: users.advisor1.fullName, staffEmail: users.advisor1.email, staffRole: 'advisor', occurredAt: new Date() } }, { upsert: true });
  for (const user of Object.values(users)) await Notification.findOneAndUpdate({ user: user._id, dedupeKey: 'real-evaluation-scenarios' }, { $set: { user: user._id, title: 'Evaluation scenarios ready', message: 'Your account has prepared records for live evaluation.', isRead: false, dedupeKey: 'real-evaluation-scenarios' } }, { upsert: true });

  console.log('Real evaluation scenarios upserted for the existing accounts:', Object.fromEntries(Object.entries(accountEmails).map(([key, email]) => [key, email])));
}

main().catch((error) => { console.error('Real evaluation scenario seeding failed:', error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
