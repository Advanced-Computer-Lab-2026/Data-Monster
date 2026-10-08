const mongoose = require('mongoose');
const User = require('./models/User');
const CurriculumRequirement = require('./models/CurriculumRequirement');
require('dotenv').config();

async function resetAndSetup() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to DB.');

    const studentEmail = 'student@student.guc.edu.eg';
    const student = await User.findOne({ email: studentEmail });
    if (!student) {
      console.error('Student not found!');
      return;
    }

    // 1. COMPLETELY RESET the student's test data
    student.transcript = [];
    student.removedRequirements = [];

    console.log(`Resetting data for ${student.fullName}...`);

    // 2. Find a real requirement
    const req = await CurriculumRequirement.findOne({ major: student.major, kind: 'course' });
    if (!req) {
      console.error('No requirements found for this major');
      return;
    }
    const targetCourseCode = req.courseCode;

    // 3. Add exactly one failed attempt
    student.transcript.push({
      courseCode: targetCourseCode,
      grade: 'F',
      status: 'completed',
      semesterTaken: 1,
      academicYear: '2023/2024',
      season: 'Winter'
    });

    await student.save();
    console.log('\nSUCCESS: Student has been completely reset and given one failed course.');
    console.log('-------------------------------------------');
    console.log(`Course: ${targetCourseCode} | Grade: F | Waiver: None`);
    console.log(`Student ID: ${student._id}`);
    console.log('-------------------------------------------');
    console.log('\nNOW: Try your Postman GET /history request.');

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
  }
}

resetAndSetup();
