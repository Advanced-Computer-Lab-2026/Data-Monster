const mongoose = require('mongoose');
const User = require('./models/User');
const CurriculumRequirement = require('./models/CurriculumRequirement');
require('dotenv').config();

async function setupTestCase() {
  try {
    console.log('Connecting to MongoDB Atlas...');
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected successfully!');

    const studentEmail = 'student@student.guc.edu.eg';

    console.log(`Finding student: ${studentEmail}...`);
    const student = await User.findOne({ email: studentEmail });

    if (!student) {
      console.error('Student not found! Please check the email.');
      process.exit(1);
    }

    const req = await CurriculumRequirement.findOne({ major: student.major, kind: 'course' });
    if (!req) {
      console.error(`No curriculum requirements found for major: ${student.major}`);
      process.exit(1);
    }
    const targetCourseCode = req.courseCode;
    console.log(`Using real requirement: ${targetCourseCode} for major ${student.major}`);

    const failedCourse = {
      courseCode: targetCourseCode,
      grade: 'F',
      status: 'completed',
      semesterTaken: 1,
      academicYear: '2023/2024',
      season: 'Winter'
    };

    student.transcript.push(failedCourse);
    if (!student.removedRequirements) student.removedRequirements = [];

    await student.save();
    console.log('\nSUCCESS: Test case created!');
    console.log('-------------------------------------------');
    console.log(`Student ID (for Postman): ${student._id}`);
    console.log(`Added Failed Course: ${targetCourseCode} (Grade: F)`);
    console.log('-------------------------------------------');
    console.log('\nNext Steps:');
    console.log('1. Use the Student ID above in Postman GET /history.');
    console.log('2. Test waiver: node test-req61.js waive');
    console.log('3. Test passing: node test-req61.js pass');

  } catch (error) {
    console.error('Error setting up test case:', error);
  } finally {
    await mongoose.disconnect();
  }
}

async function handleCommand(cmd) {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    const student = await User.findOne({ email: 'student@student.guc.edu.eg' });
    if (!student) {
      console.error('Student not found');
      return;
    }

    if (cmd === 'waive') {
      if (student.transcript.length > 0) {
        const lastCourse = student.transcript[student.transcript.length - 1].courseCode;
        student.removedRequirements.push(lastCourse);
        await student.save();
        console.log(`SUCCESS: Course ${lastCourse} has been waived.`);
      }
    } else if (cmd === 'pass') {
      // Find the most recent failed course and make it a pass
      const failedIndex = student.transcript.findLastIndex(t =>
        ['F', 'U', 'W'].includes(t.grade?.toUpperCase()) || !t.grade
      );

      if (failedIndex !== -1) {
        const courseCode = student.transcript[failedIndex].courseCode;
        student.transcript[failedIndex].grade = 'A';
        // Clear waivers to ensure the pass logic is what's working
        student.removedRequirements = [];
        await student.save();
        console.log(`SUCCESS: Course ${courseCode} has been updated to grade A (Passed).`);
      } else {
        console.log('No failed courses found to pass.');
      }
    }
  } catch (e) {
    console.error(e);
  } finally {
    await mongoose.disconnect();
  }
}

const arg = process.argv[2];
if (arg === 'waive' || arg === 'pass') {
  handleCommand(arg);
} else {
  setupTestCase();
}
