const mongoose = require('mongoose');
const User = require('./models/User');
const CurriculumRequirement = require('./models/CurriculumRequirement');
require('dotenv').config();

async function debugReq61() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to DB.');

    const studentEmail = 'student@student.guc.edu.eg';
    const student = await User.findOne({ email: studentEmail });
    if (!student) {
      console.log('Student not found');
      return;
    }

    console.log(`\n--- Debugging Student: ${student.fullName} (Major: ${student.major}) ---`);

    const requirements = await CurriculumRequirement.find({ major: student.major }).lean();
    console.log(`\nFound ${requirements.length} requirements for major ${student.major}:`);
    requirements.forEach(r => console.log(`- ${r.courseCode} (${r.kind})`));

    console.log('\n--- Transcript Analysis ---');
    student.transcript.forEach((t, i) => {
      const isReq = requirements.some(r => r.courseCode === t.courseCode);
      console.log(`[${i}] ${t.courseCode} | Grade: ${t.grade} | Status: ${t.status} | IsReq: ${isReq}`);
    });

  } catch (e) {
    console.error(e);
  } finally {
    await mongoose.disconnect();
  }
}

debugReq61();
