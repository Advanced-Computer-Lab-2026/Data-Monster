const Course = require('../models/Course');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const { gradeIsFailed } = require('./advisingRules');

const ENGLISH_REQUIREMENTS = ['AS 102', 'RPW 401'];

async function bachelorProjectEligibility(student) {
  const requirements = await CurriculumRequirement.find({
    major: { $in: [student.major, 'ALL'] },
    semester: { $lte: 6 },
    kind: 'course',
    courseCode: { $exists: true, $ne: '' },
    appliesTo: { $in: ['all', 'advisingStudent'] }
  }).select('courseCode').lean();
  const requiredCodes = [...new Set(requirements.map((item) => String(item.courseCode).trim().toUpperCase()).filter(Boolean))];

  const latestByCode = new Map();
  for (const item of student.transcript || []) {
    const code = String(item.courseCode || '').trim().toUpperCase();
    if (code) latestByCode.set(code, item);
  }
  const passed = new Set([...latestByCode].filter(([, item]) => item.status === 'completed' && !gradeIsFailed(item.grade)).map(([code]) => code));
  const failed = new Set([...latestByCode].filter(([, item]) => item.status === 'completed' && gradeIsFailed(item.grade)).map(([code]) => code));
  const missingOrFailed = requiredCodes.filter((code) => !passed.has(code));
  const missing = missingOrFailed.filter((code) => !failed.has(code));
  const failedRequiredCodes = missingOrFailed.filter((code) => failed.has(code));
  const missingEnglishCodes = ENGLISH_REQUIREMENTS.filter((code) => !passed.has(code));
  const englishComplete = missingEnglishCodes.length === 0;
  const courseCodes = [...new Set([...missing, ...missingEnglishCodes])];
  const courses = await Course.find({ code: { $in: courseCodes } }).select('code name').lean();
  const names = new Map(courses.map((course) => [String(course.code).toUpperCase(), course.name]));
  const describe = (code) => ({ code, name: names.get(code) || code });

  return {
    eligible: englishComplete && missingOrFailed.every((code) => failed.has(code)) && failedRequiredCodes.length <= 2,
    failedCourseCount: failedRequiredCodes.length,
    failedCourseCodes: failedRequiredCodes,
    missingCourses: missing.map(describe),
    missingEnglishCourses: missingEnglishCodes.map(describe),
    missingOrFailed,
    englishComplete
  };
}

module.exports = { bachelorProjectEligibility, ENGLISH_REQUIREMENTS };
