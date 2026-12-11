const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('../models/User');
const AcademicTerm = require('../models/AcademicTerm');
const StandardScheduleTemplate = require('../models/StandardScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const CourseOffering = require('../models/CourseOffering');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing from server/.env');
  await mongoose.connect(process.env.MONGO_URI);

  const advisor = await User.findOne({ email: 'advisor@guc.edu.eg', role: 'advisor', isActive: true });
  if (!advisor) throw new Error('Dr. Salma Hassan advisor account was not found');
  const term = await AcademicTerm.findOne({ name: 'Winter 2027' });
  if (!term) throw new Error('Winter 2027 academic term was not found');
  const studyGroup = '5th Semester - Group 1';
  const template = await StandardScheduleTemplate.findOne({ major: 'CS', semester: 5, studyGroup, term: term._id });
  if (!template?.entries?.length) throw new Error('A complete CS semester 5 schedule template was not found');

  let student = await User.findOne({ studentId: '61-2408' });
  if (!student) student = new User({
    fullName: 'Maya Samir Adel',
    email: 'maya.samir@student.guc.edu.eg',
    password: 'password123',
    role: 'advisingStudent',
    studentId: '61-2408',
    studentType: 'advising',
    faculty: 'MET',
    major: 'CS',
    currentSemester: 5,
    studyGroup,
    gpa: 3.05,
    academicStanding: 'Good Academic Standing',
    assignedAdvisorEmail: advisor.email,
    advisingReason: 'Semester advising',
    workflowStatus: 'Draft',
    scheduleStatus: 'Draft',
    blockingStep: 'Complete course selection',
    transcript: []
  });
  Object.assign(student, {
    fullName: 'Maya Samir Adel',
    email: 'maya.samir@student.guc.edu.eg',
    role: 'advisingStudent',
    studentId: '61-2408',
    studentType: 'advising',
    faculty: 'MET',
    major: 'CS',
    currentSemester: 5,
    studyGroup,
    gpa: 3.05,
    academicStanding: 'Good Academic Standing',
    assignedAdvisorEmail: advisor.email,
    advisingReason: 'Semester advising',
    workflowStatus: 'Draft',
    scheduleStatus: 'Draft',
    blockingStep: 'Complete course selection',
    transcript: []
  });
  await student.save();

  const entries = template.entries.map((entry) => ({ course: entry.course, offering: entry.offering, slot: entry.slot }));
  await StudentSchedule.findOneAndUpdate(
    { student: student._id, term: term._id, scheduleType: 'advising' },
    { $set: {
      student: student._id, term: term._id, scheduleType: 'advising', status: 'draft',
      version: 1, entries, mandatoryCourses: [], pendingCourseIds: [], additionalCourseIds: [],
      additionalCoursesApprovalStatus: 'notRequired', blockingIssues: [], slotChangeRequests: [],
      lastSavedBy: advisor.email, lastSavedAt: new Date()
    }, $unset: { reviewedAt: 1, reviewedBy: 1, bachelorProjectSeason: 1 } },
    { upsert: true, returnDocument: 'after', runValidators: true }
  );

  const schedules = await StudentSchedule.find({ term: term._id }).select('entries').lean();
  const counts = new Map();
  for (const schedule of schedules) for (const entry of schedule.entries) {
    const key = `${entry.offering}:${entry.slot}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const offering of await CourseOffering.find({ term: term._id }).select('_id slots._id slots.assignedStudentCount').lean()) {
    for (const slot of offering.slots) {
      const assignedStudentCount = counts.get(`${offering._id}:${slot._id}`) || 0;
      await CourseOffering.updateOne(
        { _id: offering._id, 'slots._id': slot._id },
        { $set: { 'slots.$.assignedStudentCount': assignedStudentCount } }
      );
    }
  }

  console.log('Created Maya Samir Adel (61-2408) with a complete Winter 2027 draft assigned to Dr. Salma Hassan (advisor@guc.edu.eg).');
}

main().catch((error) => {
  console.error('Unable to seed Salma review student:', error.message);
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect();
});
