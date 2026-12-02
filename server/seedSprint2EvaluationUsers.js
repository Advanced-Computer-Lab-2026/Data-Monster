const path = require('node:path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');
const CurriculumRequirement = require('./models/CurriculumRequirement');

dotenv.config({ path: path.resolve(__dirname, '.env') });

const password = 'password123';
const staff = (fullName, email, role) => ({ fullName, email, password, role, isActive: true });
const student = (fullName, email, studentId, major, currentSemester, studyGroup, gpa, academicStanding, assignedAdvisorEmail, transcript = []) => ({
  fullName, email, password, role: 'advisingStudent', isActive: true, studentId,
  studentType: 'advising', faculty: 'MET', major, currentSemester, studyGroup, gpa,
  academicStanding, workflowStatus: 'Draft', scheduleStatus: 'Draft', advisingReason: 'Semester advising',
  isInAdvisingSystem: true, inAdvisingSystem: true, assignedAdvisorEmail, transcript
});

const winterOrSpring = (semester) => semester % 2 === 0 ? 'Spring' : 'Winter';
const academicYear = (semester) => `${2021 + Math.floor((semester - 1) / 2)}/${2022 + Math.floor((semester - 1) / 2)}`;
const transcriptRow = (courseCode, semesterTaken, grade = '3.0', status = 'completed') => ({
  courseCode, semesterTaken, grade, status, academicYear: academicYear(semesterTaken),
  season: winterOrSpring(semesterTaken), attempt: 'regular'
});

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing from server/.env.');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });

  const emails = [
    'sprint2.eval.admin@guc.edu.eg', 'sprint2.eval.coordinator@guc.edu.eg',
    'sprint2.eval.advisor1@guc.edu.eg', 'sprint2.eval.advisor2@guc.edu.eg',
    'sprint2.normal.swap1@student.guc.edu.eg', 'sprint2.normal.swap2@student.guc.edu.eg',
    'sprint2.normal.noschedule@student.guc.edu.eg', 'sprint2.advising.mandatory@student.guc.edu.eg',
    'sprint2.advising.bachelor@student.guc.edu.eg', 'sprint2.advising.exitexam@student.guc.edu.eg',
    'sprint2.advising.extrahours@student.guc.edu.eg'
  ];
  const studentIds = ['69-9001', '69-9002', '69-9003', '69-9101', '69-9102', '69-9103', '69-9104'];
  const collisions = await User.find({ $or: [{ email: { $in: emails } }, { studentId: { $in: studentIds } }] })
    .select('email studentId').lean();
  if (collisions.length) {
    const labels = collisions.map((user) => `${user.email}${user.studentId ? ` (${user.studentId})` : ''}`).join(', ');
    throw new Error(`Refusing to change existing accounts; resolve these identity collisions first: ${labels}`);
  }

  const requirementRows = await CurriculumRequirement.find({
    major: { $in: ['CS', 'ALL'] }, semester: { $lte: 6 }, kind: 'course',
    courseCode: { $exists: true, $ne: '' }, appliesTo: { $in: ['all', 'advisingStudent'] }
  }).select('courseCode semester').lean();
  const semesterByCode = new Map();
  for (const row of requirementRows) {
    const code = String(row.courseCode).trim().toUpperCase();
    semesterByCode.set(code, Math.min(semesterByCode.get(code) || Infinity, row.semester));
  }
  if (!semesterByCode.size) throw new Error('No CS curriculum requirements were found; seed curriculum before creating demo users.');

  const requiredCodes = [...semesterByCode.keys()].sort();
  const bachelorTranscript = requiredCodes.map((code) => transcriptRow(code, semesterByCode.get(code)));
  bachelorTranscript.push(transcriptRow('AS 102', 1), transcriptRow('RPW 401', 6));
  const exitExamTranscript = bachelorTranscript.map((row) => ({ ...row }));
  const exitExamCourse = requiredCodes[0];
  const exitExamRow = exitExamTranscript.find((row) => row.courseCode === exitExamCourse);
  exitExamRow.grade = 'F';

  const accounts = [
    staff('Sprint 2 Evaluation Administrator', 'sprint2.eval.admin@guc.edu.eg', 'administrator'),
    staff('Sprint 2 Evaluation Coordinator', 'sprint2.eval.coordinator@guc.edu.eg', 'coordinator'),
    staff('Sprint 2 Evaluation Advisor One', 'sprint2.eval.advisor1@guc.edu.eg', 'advisor'),
    staff('Sprint 2 Evaluation Advisor Two', 'sprint2.eval.advisor2@guc.edu.eg', 'advisor'),
    {
      fullName: 'Sprint 2 Normal Swap Student One', email: 'sprint2.normal.swap1@student.guc.edu.eg', password,
      role: 'normalStudent', isActive: true, studentId: '69-9001', studentType: 'normal', faculty: 'MET',
      major: 'CS', currentSemester: 5, studyGroup: '5th Semester - Group 1', gpa: 3.0, academicStanding: 'Good Academic Standing', workflowStatus: 'Schedule Assigned'
    },
    {
      fullName: 'Sprint 2 Normal Swap Student Two', email: 'sprint2.normal.swap2@student.guc.edu.eg', password,
      role: 'normalStudent', isActive: true, studentId: '69-9002', studentType: 'normal', faculty: 'MET',
      major: 'CS', currentSemester: 5, studyGroup: '5th Semester - Group 2', gpa: 2.8, academicStanding: 'Good Academic Standing', workflowStatus: 'Schedule Assigned'
    },
    {
      fullName: 'Sprint 2 Normal Student No Schedule', email: 'sprint2.normal.noschedule@student.guc.edu.eg', password,
      role: 'normalStudent', isActive: true, studentId: '69-9003', studentType: 'normal', faculty: 'MET',
      major: 'DMET', currentSemester: 4, studyGroup: '4th Semester - Group 1', gpa: 3.1, academicStanding: 'Good Academic Standing', workflowStatus: 'Not Started'
    },
    student('Sprint 2 Advising Mandatory Candidate', 'sprint2.advising.mandatory@student.guc.edu.eg', '69-9101', 'CS', 5, '5th Semester - Group 1', 1.82, 'Probation', 'sprint2.eval.advisor1@guc.edu.eg', [
      transcriptRow('CSEN 102', 1, 'F'), transcriptRow('MATH 103', 1, '', 'unattended')
    ]),
    student('Sprint 2 Advising Bachelor Eligible', 'sprint2.advising.bachelor@student.guc.edu.eg', '69-9102', 'CS', 7, '7th Semester - Group 1', 3.25, 'Good Academic Standing', 'sprint2.eval.advisor1@guc.edu.eg', bachelorTranscript),
    student('Sprint 2 Advising Exit Exam Candidate', 'sprint2.advising.exitexam@student.guc.edu.eg', '69-9103', 'CS', 8, '8th Semester - Group 1', 2.65, 'Good Academic Standing', 'sprint2.eval.advisor2@guc.edu.eg', exitExamTranscript),
    student('Sprint 2 Advising Extra Hours Candidate', 'sprint2.advising.extrahours@student.guc.edu.eg', '69-9104', 'DMET', 5, '5th Semester - Group 2', 2.45, 'Good Academic Standing', 'sprint2.eval.advisor2@guc.edu.eg', [
      transcriptRow('DMET 101', 1), transcriptRow('AS 102', 1), transcriptRow('RPW 401', 4)
    ])
  ];

  const created = await User.insertMany(accounts, { ordered: true });
  process.stdout.write(`Created ${created.length} new Sprint 2 evaluation accounts.\n`);
  for (const account of accounts) process.stdout.write(`${account.role}\t${account.email}${account.studentId ? `\t${account.studentId}` : ''}\n`);
  process.stdout.write(`Development password for all: ${password}\n`);
  process.stdout.write(`Bachelor project fixture: all ${requiredCodes.length} CS semester 1–6 curriculum courses plus AS 102 and RPW 401 are passed.\n`);
  process.stdout.write(`Exit-exam fixture: one required course (${exitExamCourse}) is failed; other required and English courses are passed.\n`);
}

main()
  .catch((error) => { process.stderr.write(`Evaluation account seed failed: ${error.message}\n`); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
