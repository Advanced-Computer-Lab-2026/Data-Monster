const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const StudentActionRequest = require('../models/StudentActionRequest');
const StudentSchedule = require('../models/StudentSchedule');
const GraduationPlan = require('../models/GraduationPlan');
const User = require('../models/User');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing from server/.env');
  await mongoose.connect(process.env.MONGO_URI);

  const course = await Course.findOne({ code: 'TEST 108' }).select('_id').lean();
  if (course) {
    const courseId = course._id;
    await Promise.all([
      CourseOffering.deleteMany({ course: courseId }),
      CurriculumRequirement.deleteMany({ $or: [{ courseCode: 'TEST 108' }, { key: 'CS-5-course-TEST-108' }] }),
      StudentActionRequest.deleteMany({
        type: 'exitExam',
        $or: [{ relatedId: 'TEST 108' }, { 'exitExam.courseCode': 'TEST 108' }, { 'exitExam.course': courseId }]
      }),
      StudentSchedule.updateMany({}, { $pull: {
        entries: { course: courseId },
        mandatoryCourses: courseId,
        additionalCourseIds: courseId,
        pendingCourseIds: courseId
      } }),
      GraduationPlan.updateMany({}, { $pull: { assignments: { course: courseId } } }),
      User.updateMany({ 'transcript.courseCode': 'TEST 108' }, { $pull: { transcript: { courseCode: 'TEST 108' } } }),
      Course.updateMany({ prerequisiteCodes: 'TEST 108' }, { $pull: { prerequisiteCodes: 'TEST 108' } })
    ]);
    await Course.deleteOne({ _id: courseId });
  }

  const [remainingCourse, remainingRequirement, remainingRequest, remainingOffering, remainingTranscript] = await Promise.all([
    Course.exists({ code: 'TEST 108' }),
    CurriculumRequirement.exists({ $or: [{ courseCode: 'TEST 108' }, { key: 'CS-5-course-TEST-108' }] }),
    StudentActionRequest.exists({ type: 'exitExam', $or: [{ relatedId: 'TEST 108' }, { 'exitExam.courseCode': 'TEST 108' }] }),
    course ? CourseOffering.exists({ course: course._id }) : null,
    User.exists({ 'transcript.courseCode': 'TEST 108' })
  ]);
  if (remainingCourse || remainingRequirement || remainingRequest || remainingOffering || remainingTranscript) {
    throw new Error('TEST 108 or one of its fixture references remains in the database');
  }
  console.log('Removed TEST 108 and cleaned its seeded fixture references.');
}

main().catch((error) => {
  console.error('Unable to remove TEST 108:', error.message);
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect();
});
