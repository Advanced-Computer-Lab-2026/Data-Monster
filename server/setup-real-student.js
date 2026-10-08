const mongoose = require('mongoose');
const User = require('./models/User');
const CurriculumRequirement = require('./models/CurriculumRequirement');
require('dotenv').config();

async function setupRealStudent() {
  try {
    console.log('Connecting to MongoDB...');

    // We use the URI from .env.
    // If you still get ETIMEOUT, it is 100% a Network/Firewall/IP issue, not a code issue.
    await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
    });

    console.log('Connected successfully!');

    const studentEmail = 'mariam.adel@student.guc.edu.eg';
    const student = await User.findOne({ email: studentEmail });

    if (!student) {
      console.error('Student not found!');
      process.exit(1);
    }

    console.log(`Setting up test case for: ${student.fullName}`);

    const req = await CurriculumRequirement.findOne({ major: student.major, kind: 'course' });
    if (!req) {
      console.error(`No curriculum requirements found for major: ${student.major}`);
      process.exit(1);
    }
    const targetCourseCode = req.courseCode;

    student.transcript = student.transcript.filter(t => t.courseCode !== targetCourseCode);

    student.transcript.push({
      courseCode: targetCourseCode,
      grade: 'F',
      status: 'completed',
      semesterTaken: 1,
      academicYear: '2023/2024',
      season: 'Winter'
    });

    if (student.removedRequirements) {
      student.removedRequirements = student.removedRequirements.filter(r => r !== targetCourseCode);
    } else {
      student.removedRequirements = [];
    }

    await student.save();

    console.log('\nSUCCESS: Real student updated!');
    console.log('-------------------------------------------');
    console.log(`Student: ${student.fullName}`);
    console.log(`Course: ${targetCourseCode} | Grade: F`);
    console.log(`MongoID: ${student._id}`);
    console.log('-------------------------------------------');

  } catch (error) {
    console.error('Detailed Error:', error);
  } finally {
    await mongoose.disconnect();
  }
}

setupRealStudent();
