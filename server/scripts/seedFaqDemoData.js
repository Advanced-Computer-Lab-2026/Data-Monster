require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const FaqItem = require('../models/FaqItem');
const Notification = require('../models/Notification');

const MARKER = 'faq-demo-v2:';

async function main() {
  await connectDB();
  const [normalStudents, advisingStudents, coordinator, advisor] = await Promise.all([
    User.find({ role: 'normalStudent', isActive: true }).sort({ studentId: 1 }).limit(2),
    User.find({ role: 'advisingStudent', isActive: true }).sort({ studentId: 1 }).limit(2),
    User.findOne({ role: 'coordinator', isActive: true }).sort({ email: 1 }),
    User.findOne({ role: 'advisor', isActive: true }).sort({ email: 1 }),
  ]);
  if (normalStudents.length < 2 || advisingStudents.length < 2 || !coordinator || !advisor) {
    throw new Error('Demo data needs two active normal students, two active advising students, one coordinator, and one advisor in the database.');
  }

  await FaqItem.deleteMany({ kind: 'question', studentUsername: new RegExp(`^${MARKER}`) });
  const definitions = [
    { key: 'normal-pending-1', student: normalStudents[0], question: 'Can I change my assigned tutorial group after schedules are published?', status: 'pending', audience: 'all' },
    { key: 'normal-pending-2', student: normalStudents[1], question: 'Where can I check whether a group swap request was completed?', status: 'pending', audience: 'all' },
    { key: 'advising-pending-1', student: advisingStudents[0], question: 'Can I update my course preferences after my advisor starts the draft?', status: 'pending', audience: 'advising' },
    { key: 'advising-pending-2', student: advisingStudents[1], question: 'What should I do if a mandatory course is missing from my draft schedule?', status: 'pending', audience: 'advising' },
    { key: 'published-all-1', student: normalStudents[0], question: 'Where can I find my published weekly schedule?', answer: 'Open My Schedule from the navigation. Your published lecture, tutorial, and lab groups are shown there.', status: 'answered', audience: 'all', answeredBy: coordinator._id },
    { key: 'published-all-2', student: advisingStudents[0], question: 'How do I know when a course is offered this term?', answer: 'Check the course offerings published for the active academic term. Only published offerings are available for scheduling.', status: 'answered', audience: 'all', answeredBy: coordinator._id },
    { key: 'published-advising-1', student: advisingStudents[0], question: 'How do I submit my scheduling preferences?', answer: 'Open Preferences, rank the available course groups, and save before the published deadline. Your advisor will use them to prepare a draft.', status: 'answered', audience: 'advising', answeredBy: advisor._id },
    { key: 'published-advising-2', student: advisingStudents[1], question: 'How do I request a slot change?', answer: 'Open Slot Changes, select the affected course slot, explain the requested change, and submit it for advisor review.', status: 'answered', audience: 'advising', answeredBy: advisor._id },
    { key: 'report-pending-1', student: normalStudents[1], question: 'Can someone remove another student from their assigned group?', status: 'pending', audience: 'all', reportedAt: new Date(), reportedBy: coordinator._id, reportReason: 'The wording may encourage inappropriate interference with another student’s schedule.', reportStatus: 'pending' },
    { key: 'report-pending-2', student: advisingStudents[1], question: 'Can I submit another student’s personal information here?', status: 'pending', audience: 'advising', reportedAt: new Date(), reportedBy: advisor._id, reportReason: 'This question may expose another student’s private information.', reportStatus: 'pending' },
    { key: 'report-approved-1', student: advisingStudents[0], question: 'Can I use the FAQ to post insulting comments about a staff member?', status: 'pending', audience: 'advising', reportedAt: new Date(), reportedBy: coordinator._id, reportReason: 'The question contains disrespectful language directed at university staff.', reportStatus: 'approved' },
    { key: 'report-approved-2', student: normalStudents[0], question: 'Can I use another student’s account to change their schedule?', status: 'pending', audience: 'all', reportedAt: new Date(), reportedBy: advisor._id, reportReason: 'This asks about unauthorized access to another student’s account.', reportStatus: 'approved' },
    { key: 'report-rejected-1', student: normalStudents[0], question: 'How do I reset my password if I cannot sign in?', status: 'pending', audience: 'all', reportedAt: new Date(), reportedBy: coordinator._id, reportReason: 'Initially flagged as account-related, but it is a legitimate support question.', reportStatus: 'rejected' },
    { key: 'report-rejected-2', student: advisingStudents[1], question: 'Can I ask my advisor to explain a schedule decision?', status: 'pending', audience: 'advising', reportedAt: new Date(), reportedBy: advisor._id, reportReason: 'Initially flagged as unnecessary, but it is a reasonable advising question.', reportStatus: 'rejected' },
  ];

  const created = await FaqItem.insertMany(definitions.map(({ key, student, ...fields }) => ({
    kind: 'question', student: student._id, studentUsername: `${MARKER}${key}`, ...fields,
  })));
  const approved = definitions.filter((item) => item.reportStatus === 'approved');
  for (const item of approved) {
    const index = definitions.indexOf(item);
    const saved = created[index];
    await Notification.updateOne(
      { user: item.student._id, dedupeKey: `${MARKER}${item.key}` },
      { $setOnInsert: { user: item.student._id, dedupeKey: `${MARKER}${item.key}`, title: 'Disciplinary meeting requested', message: 'Please contact the Dean’s office to arrange a disciplinary meeting regarding a question you submitted in the FAQ section.', isRead: false } },
      { upsert: true },
    );
    if (!saved) throw new Error('Unable to verify seeded FAQ report.');
  }
  console.log(`Seeded ${created.length} FAQ demo questions using ${normalStudents.length} normal and ${advisingStudents.length} advising student accounts.`);
  console.log('Includes pending student questions, answers for both audiences, and two reports in each review outcome.');
}

main().catch((error) => { console.error('FAQ demo seed failed:', error.message); process.exitCode = 1; }).finally(async () => { await mongoose.disconnect().catch(() => {}); });
