const mongoose = require('mongoose');
const User = require('./models/User');
const CurriculumRequirement = require('./models/CurriculumRequirement');
require('dotenv').config();

async function traceReq61() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    const studentEmail = 'student@student.guc.edu.eg';
    const student = await User.findOne({ email: studentEmail });
    if (!student) { console.log('Student not found'); return; }

    console.log(`\n--- TRACING REQ 61 for ${student.fullName} ---`);
    console.log(`Major: ${student.major}`);

    const requirements = await CurriculumRequirement.find({ major: student.major }).lean();
    const requirementCodes = requirements.map(r => r.courseCode?.trim().toUpperCase()).filter(Boolean);
    console.log(`Requirements: [${requirementCodes.join(', ')}]`);

    const removedReqs = (student.removedRequirements || []).map(r => r?.trim().toUpperCase());
    console.log(`Removed Requirements: [${removedReqs.join(', ')}]`);

    const failedGrades = ['F', 'U', 'W'];
    const passedCodes = student.transcript
      .filter(t => t.status === 'completed' && t.grade && !failedGrades.includes(t.grade.toUpperCase()))
      .map(t => t.courseCode?.trim().toUpperCase())
      .filter(Boolean);
    console.log(`Passed Codes: [${passedCodes.join(', ')}]`);

    console.log('\n--- Transcript Detail ---');
    student.transcript.forEach((t, i) => {
      const code = t.courseCode?.trim().toUpperCase();
      const isReq = requirementCodes.includes(code);
      const isRemoved = removedReqs.includes(code);
      const isFailed = t.status === 'completed' && (failedGrades.includes(t.grade?.toUpperCase()) || !t.grade);
      const isNotPassed = !passedCodes.includes(code);

      console.log(`[${i}] ${code} | Grade: ${t.grade} | Status: ${t.status} | Req: ${isReq} | Rem: ${isRemoved} | Fail: ${isFailed} | NotPassed: ${isNotPassed} | RESULT: ${isReq && !isRemoved && isFailed && isNotPassed}`);
    });

  } catch (e) {
    console.error(e);
  } finally {
    await mongoose.disconnect();
  }
}

traceReq61();
