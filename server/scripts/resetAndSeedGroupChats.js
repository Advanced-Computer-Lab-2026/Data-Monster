require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const StudentChatMessage = require('../models/StudentChatMessage');
const StaffChatMessage = require('../models/StaffChatMessage');

const studentTexts = [
  'Hi everyone!', 'Hello! How is registration going?', 'Did the new schedules get published?',
  'I can see mine now, thanks.', 'Good morning, everyone.', 'Has anyone checked their tutorial group?',
  'Yes, it appears on my schedule.', 'Thanks for confirming.', 'Hope your week is going well.',
  'Does anyone know when classes start?', 'The term calendar has the date.', 'I will check it, thank you.',
  'Good luck with registration!', 'Thanks! Good luck to you too.', 'Have a great day!'
];
const staffTexts = [
  'Good morning, team.', 'Morning! Hope everyone is well.', 'Has the schedule update been shared?',
  'Yes, the latest version is available.', 'Thanks for the update.', 'I will review it today.',
  'Please let us know if you spot any conflicts.', 'Will do.', 'The advising queue is up to date.',
  'Thanks for checking.', 'I have finished my review.', 'Great, thank you.',
  'Let’s follow up on the remaining requests.', 'I will take care of that.', 'Have a good day, everyone.'
];

function createRows(texts, users, roles, startTime) {
  return texts.map((message, index) => {
    const user = users[index % users.length];
    return {
      message,
      sender: user._id,
      senderName: user.fullName,
      senderRole: user.role,
      createdAt: new Date(startTime + index * 60_000),
      updatedAt: new Date(startTime + index * 60_000),
    };
  });
}

async function main() {
  await connectDB();
  const [normal, advising, advisors, coordinators, admins] = await Promise.all([
    User.find({ role: 'normalStudent', isActive: true }).sort({ studentId: 1 }).limit(2),
    User.find({ role: 'advisingStudent', isActive: true }).sort({ studentId: 1 }).limit(2),
    User.find({ role: 'advisor', isActive: true }).sort({ email: 1 }).limit(2),
    User.find({ role: 'coordinator', isActive: true }).sort({ email: 1 }).limit(2),
    User.find({ role: 'administrator', isActive: true }).sort({ email: 1 }).limit(2),
  ]);
  if (!normal.length || !advising.length || !advisors.length || !coordinators.length || !admins.length) {
    throw new Error('Need active normal and advising students, advisors, coordinators, and administrators to seed both rooms.');
  }
  const studentUsers = [...normal, ...advising];
  const staffUsers = [...advisors, ...coordinators, ...admins];
  const startTime = Date.now() - 15 * 60_000;

  const [oldStudents, oldStaff] = await Promise.all([
    StudentChatMessage.deleteMany({}),
    StaffChatMessage.deleteMany({}),
  ]);
  const [newStudents, newStaff] = await Promise.all([
    StudentChatMessage.insertMany(createRows(studentTexts, studentUsers, null, startTime)),
    StaffChatMessage.insertMany(createRows(staffTexts, staffUsers, null, startTime)),
  ]);
  console.log(`Removed ${oldStudents.deletedCount} student-room and ${oldStaff.deletedCount} staff-room messages.`);
  console.log(`Added ${newStudents.length} student-room and ${newStaff.length} staff-room messages using existing active user accounts.`);
}

main().catch((error) => { console.error('Group chat demo data update failed:', error.message); process.exitCode = 1; }).finally(async () => { await mongoose.disconnect().catch(() => {}); });
