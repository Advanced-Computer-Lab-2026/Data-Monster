const mongoose = require('mongoose');
const User = require('./models/User');
const CurriculumRequirement = require('./models/CurriculumRequirement');
require('dotenv').config();

async function diagnoseReq61() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    const studentEmail = 'student@student.guc.edu.eg';
    const targetCourse = 'CS101';

    const student = await User.findOne({ email: studentEmail });
    if (!student) {
      console.error('Student not found!');
      return;
    }

    console.log(`--- Diagnosing Req 61 for ${student.fullName} ---`);
    console.log(`Student Major: ${student.major}`);

    const requirements = await CurriculumRequirement.find({ major: student.major });
    const isRequirement = requirements.some(r => r.courseCode === targetCourse);
    console.log(`Is ${targetCourse} a requirement for ${student.major}? ${isRequirement}`);

    const removedReqs = student.removedRequirements || [];
    const isRemoved = removedReqs.includes(targetCourse);
    console.log(`Is ${targetCourse} in removedRequirements? ${isRemoved}`);

    const transcriptEntry = student.transcript.find(t => t.courseCode === targetCourse);
    if (!transcriptEntry) {
      console.log(`Course ${targetCourse} NOT found in transcript.`);
    } else {
      console.log(`Transcript entry for ${targetCourse}: Grade=${transcriptEntry.grade}, Status=${transcriptEntry.status}`);
      const isFailed = transcriptEntry.status === 'completed' && (['F', 'U', 'W'].includes(transcriptEntry.grade?.toUpperCase()) || !transcriptEntry.grade);
      console.log(`Is it categorized as failed/unattended? ${isFailed}`);
    }

    const passed = student.transcript.some(t => t.courseCode === targetCourse && t.status === 'completed' && !['F', 'U', 'W'].includes(t.grade?.toUpperCase()) && t.grade);
    console.log(`Has the student already passed ${targetCourse}? ${passed}`);

    if (!isRequirement || isRemoved || !transcriptEntry || !isFailed || passed) {
      console.log('\nRESULT: Course is correctly filtered OUT of mandatory candidates.');
    } else {
      console.log('\nRESULT: Course SHOULD be in mandatory candidates. Check controller logic.');
    }

  } catch (error) {
    console.error(error);
  } finally {
    await mongoose.disconnect();
  }
}

diagnoseReq61();
