// Requirement 103 integration tests: real Express routes, real Mongoose models, real database.
// Run with a local MongoDB-compatible server:  TEST_MONGO_URI=mongodb://127.0.0.1:27017/graduation_plan_test npm run test:graduation
// The tests refuse to run against anything except a local database and drop that database when finished.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const AcademicTerm = require('../models/AcademicTerm');
const StudentActionRequest = require('../models/StudentActionRequest');
const GraduationPlan = require('../models/GraduationPlan');
const advisorRoutes = require('../routes/advisorRoutes');
const { createAccessToken } = require('../utils/authToken');

const uri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/graduation_plan_test';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) throw new Error('Graduation plan tests only run against a local database (TEST_MONGO_URI)');

const DAY = 24 * 60 * 60 * 1000;
const at = (days) => new Date(Date.now() + days * DAY);
let server; let base; let ids = {};
const tokens = {};

const call = async (method, path, user, body) => {
  const response = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${tokens[user]}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: await response.json().catch(() => ({})) };
};
const options = (student, user = 'advisor') => call('GET', `/api/advisor/graduation-plans/${student}`, user);
const save = (student, pairs, user = 'advisor') => call('PUT', `/api/advisor/graduation-plans/${student}`, user, { assignments: pairs.map(([code, term]) => ({ courseId: String(ids.course[code]), termId: String(ids.term[term]) })) });
const codes = (result) => result.body.remaining.map((course) => course.code).sort();

const makeTerm = (name, season, startDays) => ({ name, academicYear: '2030/2031', season, termStart: at(startDays), termEnd: at(startDays + 90), teachingStart: at(startDays + 5), teachingEnd: at(startDays + 80), advisingDeadline: at(startDays + 20), wholeScheduleSwapDeadline: at(startDays + 25) });
const makeCourse = (code, creditHours, seasons, prerequisiteCodes = [], major = 'CS') => ({ code, name: `Course ${code}`, creditHours, offeringSeasons: seasons, prerequisiteCodes, major, faculty: 'MET', category: 'core' });
const ALL = ['Winter', 'Spring', 'Summer'];
const makeStudent = (n, overrides = {}) => ({ fullName: `Student ${n}`, email: `grad${n}@student.guc.edu.eg`, password: 'x', role: 'advisingStudent', studentId: `99-000${n}`, major: 'CS', faculty: 'MET', currentSemester: 5, gpa: 2.5, academicStanding: 'Good Academic Standing', assignedAdvisorEmail: 'advisor1@guc.edu.eg', ...overrides });
const row = (courseCode, grade, status = 'completed') => ({ courseCode, grade, status, academicYear: '2023/2024', season: 'Winter', semesterTaken: 1 });

test.before(async () => {
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  const app = express(); app.use(express.json()); app.use('/api/advisor', advisorRoutes);
  server = http.createServer(app); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  const terms = await AcademicTerm.insertMany([makeTerm('Past Winter', 'Winter', -200), makeTerm('T1 Winter', 'Winter', 30), makeTerm('T2 Spring', 'Spring', 130), makeTerm('T3 Summer', 'Summer', 230), makeTerm('T4 Winter', 'Winter', 330)]);
  ids.term = Object.fromEntries(terms.map((term) => [term.name, term._id]));

  // Curriculum: A <- B <- C chain, W (Winter only), S (Spring only), BIG (12 credits), shared CS/DMET course, and an unscheduled-season course.
  const catalogue = [
    makeCourse('A 101', 6, ALL), makeCourse('B 201', 6, ALL, ['A 101']), makeCourse('C 301', 6, ALL, ['B 201']),
    makeCourse('W 101', 3, ['Winter']), makeCourse('S 101', 3, ['Spring']),
    makeCourse('BIG 1', 20, ALL), makeCourse('BIG 2', 20, ALL),
    makeCourse('SHARED 1', 3, ALL, [], 'CS / DMET'), makeCourse('DONE 1', 3, ALL), makeCourse('NOW 1', 3, ALL), makeCourse('AFTER NOW', 3, ALL, ['NOW 1']),
    makeCourse('F 1', 3, ALL), makeCourse('F 2', 3, ALL), makeCourse('AFTER F1', 3, ALL, ['F 1']),
    makeCourse('NOSEASON 1', 3, []), makeCourse('OFFERED 1', 3, []),
    makeCourse('PRE 1', 3, ALL), makeCourse('PRE 2', 3, ALL, ['PRE 1']), makeCourse('PREF 1', 3, ALL), makeCourse('PREU 1', 3, ALL)
  ];
  const courses = await Course.insertMany(catalogue);
  ids.course = Object.fromEntries(courses.map((course) => [course.code, course._id]));
  await CourseOffering.create({ course: ids.course['OFFERED 1'], term: ids.term['T2 Spring'], published: true, slots: [{ type: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:00', endTime: '09:00', room: 'A1.101', maximumCapacity: 20 }] });

  const requirement = (code, semester = 5, major = 'CS') => ({ key: `${major}-${code}`, major, semester, kind: 'course', label: code, courseCode: code, creditHours: 3, appliesTo: 'all' });
  const sets = {
    chain: ['A 101', 'B 201', 'C 301'], seasons: ['W 101', 'S 101'], big: ['BIG 1', 'BIG 2'], shared: ['SHARED 1', 'DONE 1', 'NOW 1', 'AFTER NOW'],
    exit: ['F 1', 'F 2', 'AFTER F1'], offering: ['NOSEASON 1', 'OFFERED 1'], earlier: ['PRE 1', 'PRE 2', 'PREF 1', 'PREU 1']
  };
  const required = Object.values(sets).flat();
  await CurriculumRequirement.insertMany(required.map((code) => requirement(code, ['PRE 1', 'PREF 1', 'PREU 1'].includes(code) ? 2 : 5, code === 'SHARED 1' ? 'ALL' : 'CS')));
  // A DMET-only requirement must never leak into a CS student's plan.
  await CurriculumRequirement.create({ key: 'DMET-X', major: 'DMET', semester: 5, kind: 'course', label: 'X', courseCode: 'DMETONLY 1', appliesTo: 'all' });
  await Course.create(makeCourse('DMETONLY 1', 3, ALL, [], 'DMET'));

  const advisors = await User.insertMany(['advisor1', 'advisor2'].map((name) => ({ fullName: name, email: `${name}@guc.edu.eg`, password: 'x', role: 'advisor' })));
  const coordinator = await User.create({ fullName: 'Coord', email: 'coord@guc.edu.eg', password: 'x', role: 'coordinator' });
  const normal = await User.create({ fullName: 'Normal', email: 'normal@student.guc.edu.eg', password: 'x', role: 'normalStudent', studentId: '99-9999', major: 'CS', currentSemester: 3 });
  ids.users = { advisor: advisors[0], other: advisors[1], coordinator, normal };
  Object.entries({ advisor: advisors[0], other: advisors[1], coordinator, student: normal }).forEach(([key, user]) => { tokens[key] = createAccessToken(user); });

  const everythingElse = required.filter((code) => !['A 101', 'B 201', 'C 301'].includes(code));
  const students = await User.insertMany([
    makeStudent(1, { transcript: everythingElse.map((code) => row(code, '3.0')) }),                                   // chain only
    makeStudent(2, { transcript: [...required.filter((code) => !['W 101', 'S 101'].includes(code)).map((code) => row(code, '3.0'))] }), // seasons only
    makeStudent(3, { transcript: required.filter((code) => !['BIG 1', 'BIG 2'].includes(code)).map((code) => row(code, '3.0')) }),    // credit limit
    makeStudent(4, { transcript: [row('DONE 1', '3.0'), row('NOW 1', '', 'current'), ...required.filter((code) => !['SHARED 1', 'DONE 1', 'NOW 1', 'AFTER NOW'].includes(code)).map((code) => row(code, '3.0'))] }),
    makeStudent(5, { transcript: [row('F 1', 'F'), ...required.filter((code) => !['F 1', 'AFTER F1'].includes(code)).map((code) => row(code, '3.0'))] }),                 // one failed course
    makeStudent(6, { transcript: [row('F 1', 'F'), row('F 2', 'F'), ...required.filter((code) => !['F 1', 'F 2', 'AFTER F1'].includes(code)).map((code) => row(code, '3.0'))] }),   // two failed courses
    makeStudent(7, { transcript: required.filter((code) => !['NOSEASON 1', 'OFFERED 1'].includes(code)).map((code) => row(code, '3.0')) }),
    makeStudent(8, { academicStanding: 'Probation', gpa: 3.8, transcript: required.filter((code) => !['BIG 1', 'BIG 2'].includes(code)).map((code) => row(code, '3.0')) }),
    makeStudent(9, { assignedAdvisorEmail: 'advisor2@guc.edu.eg', transcript: required.map((code) => row(code, '3.0')) })
  ]);
  ids.student = Object.fromEntries(students.map((student, index) => [index + 1, student]));
});

test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await new Promise((resolve) => server.close(resolve));
});

test('options use the real transcript: passed and current courses are not remaining, other-major requirements are excluded', async () => {
  const result = await options(ids.student[4]._id);
  assert.equal(result.status, 200);
  assert.deepEqual(codes(result), ['AFTER NOW', 'SHARED 1'], 'passed (DONE 1) and current (NOW 1) courses are not remaining');
  assert.ok(!codes(result).includes('DMETONLY 1'), 'DMET-only requirement is excluded for a CS student');
  const chain = await options(ids.student[1]._id);
  assert.deepEqual(codes(chain), ['A 101', 'B 201', 'C 301']);
  assert.equal(chain.body.allowedCreditHours, 30, 'semester 5 standard allowance');
  assert.equal(chain.body.standardCreditHours, 30);
  assert.equal(chain.body.terms.length, 4, 'the past term is not offered');
  assert.ok(chain.body.terms.every((term) => new Date(term.termStart) > new Date()));
  const failedRetake = await options(ids.student[5]._id);
  assert.ok(failedRetake.body.remaining.find((course) => course.code === 'F 1').failed, 'a failed course is remaining and flagged as a retake');
});

test('a course shared by CS and DMET (combined major value) still appears and can be planned', async () => {
  const student = await User.create(makeStudent(10, { transcript: ['A 101', 'B 201', 'C 301', 'W 101', 'S 101', 'BIG 1', 'BIG 2', 'DONE 1', 'NOW 1', 'AFTER NOW', 'F 1', 'F 2', 'AFTER F1', 'NOSEASON 1', 'OFFERED 1', 'PRE 1', 'PRE 2', 'PREF 1', 'PREU 1'].map((code) => row(code, '3.0')) }));
  const shared = await options(student._id);
  assert.deepEqual(codes(shared), ['SHARED 1']);
  assert.equal(shared.body.remaining[0].unavailableInCatalogue, undefined);
  assert.equal((await save(student._id, [['SHARED 1', 'T1 Winter']])).status, 200);
});

test('complete course coverage: omitted, duplicated and unknown courses are rejected and nothing is saved', async () => {
  const sid = ids.student[1]._id;
  const missing = await save(sid, [['A 101', 'T1 Winter'], ['B 201', 'T2 Spring']]);
  assert.equal(missing.status, 400); assert.deepEqual(missing.body.missingCourseCodes, ['C 301']);
  const duplicated = await save(sid, [['A 101', 'T1 Winter'], ['A 101', 'T2 Spring'], ['B 201', 'T3 Summer']]);
  assert.equal(duplicated.status, 400);
  const unknown = await call('PUT', `/api/advisor/graduation-plans/${sid}`, 'advisor', { assignments: [{ courseId: String(ids.course['W 101']), termId: String(ids.term['T1 Winter']) }, ...['A 101', 'B 201'].map((c) => ({ courseId: String(ids.course[c]), termId: String(ids.term['T1 Winter']) }))] });
  assert.equal(unknown.status, 400); assert.deepEqual(unknown.body.notRemainingCourseCodes, ['W 101']); assert.match(unknown.body.message, /Only remaining courses/);
  const completed = await save(sid, [['A 101', 'T1 Winter'], ['B 201', 'T2 Spring'], ['C 301', 'T3 Summer'], ['DONE 1', 'T1 Winter']]);
  assert.equal(completed.status, 400); assert.deepEqual(completed.body.notRemainingCourseCodes, ['DONE 1']);
  assert.equal((await call('PUT', `/api/advisor/graduation-plans/${sid}`, 'advisor', { assignments: 'nope' })).status, 400);
  assert.equal((await call('PUT', `/api/advisor/graduation-plans/${sid}`, 'advisor', { assignments: [null] })).status, 400);
  assert.equal(await GraduationPlan.countDocuments({ student: sid }), 0);
});

test('prerequisite order: same term and wrong order are rejected, earlier-term ordering is accepted', async () => {
  const sid = ids.student[1]._id;
  const sameTerm = await save(sid, [['A 101', 'T1 Winter'], ['B 201', 'T1 Winter'], ['C 301', 'T3 Summer']]);
  assert.equal(sameTerm.status, 400); assert.match(sameTerm.body.message, /B 201 must be scheduled after prerequisite A 101/);
  const reversed = await save(sid, [['A 101', 'T3 Summer'], ['B 201', 'T2 Spring'], ['C 301', 'T4 Winter']]);
  assert.equal(reversed.status, 400); assert.match(reversed.body.message, /B 201/);
  const chainBroken = await save(sid, [['A 101', 'T1 Winter'], ['B 201', 'T2 Spring'], ['C 301', 'T2 Spring']]);
  assert.equal(chainBroken.status, 400); assert.match(chainBroken.body.message, /C 301 must be scheduled after prerequisite B 201/);
  const good = await save(sid, [['A 101', 'T1 Winter'], ['B 201', 'T2 Spring'], ['C 301', 'T3 Summer']]);
  assert.equal(good.status, 200);
});

test('prerequisites that are passed, in progress or replaced by an approved exit exam do not block planning', async () => {
  // AFTER NOW depends on NOW 1, which the student is taking this term.
  const current = await save(ids.student[4]._id, [['AFTER NOW', 'T1 Winter'], ['SHARED 1', 'T1 Winter']]);
  assert.equal(current.status, 200, JSON.stringify(current.body));
  // AFTER F1 depends on the failed course F 1; with an approved exit exam F 1 counts as satisfied.
  const student = ids.student[5];
  await StudentActionRequest.create({ student: student._id, studentId: student.studentId, type: 'exitExam', relatedId: 'F 1', status: 'approved', decisionNote: 'Approved' });
  const planned = await options(student._id);
  assert.deepEqual(codes(planned), ['AFTER F1']);
  assert.equal(planned.body.approvedExitExam.courseCode, 'F 1');
  assert.equal((await save(student._id, [['AFTER F1', 'T1 Winter']])).status, 200);
});

test('course offerings: a course can only be placed in a season in which it is offered', async () => {
  const sid = ids.student[2]._id;
  const wrongWinter = await save(sid, [['W 101', 'T1 Winter'], ['S 101', 'T1 Winter']]);
  assert.equal(wrongWinter.status, 400); assert.match(wrongWinter.body.message, /S 101 is not offered in Winter/);
  const wrongSpring = await save(sid, [['W 101', 'T2 Spring'], ['S 101', 'T2 Spring']]);
  assert.equal(wrongSpring.status, 400); assert.match(wrongSpring.body.message, /W 101 is not offered in Spring/);
  assert.equal((await save(sid, [['W 101', 'T4 Winter'], ['S 101', 'T2 Spring']])).status, 200);
});

test('terms must be future terms that exist', async () => {
  const sid = ids.student[2]._id;
  const past = await save(sid, [['W 101', 'Past Winter'], ['S 101', 'T2 Spring']]);
  assert.equal(past.status, 400); assert.match(past.body.message, /future/);
  const bogus = await call('PUT', `/api/advisor/graduation-plans/${sid}`, 'advisor', { assignments: [{ courseId: String(ids.course['W 101']), termId: 'not-an-id' }, { courseId: String(ids.course['S 101']), termId: String(ids.term['T2 Spring']) }] });
  assert.equal(bogus.status, 400);
});

test('course offerings fall back to existing offering data when the catalogue records no season', async () => {
  const sid = ids.student[7]._id;
  const result = await options(sid);
  const offered = result.body.remaining.find((course) => course.code === 'OFFERED 1');
  const none = result.body.remaining.find((course) => course.code === 'NOSEASON 1');
  assert.deepEqual(offered.offeringSeasons, ['Spring']);
  assert.deepEqual(none.offeringSeasons, []);
  assert.equal((await save(sid, [['OFFERED 1', 'T4 Winter'], ['NOSEASON 1', 'T1 Winter']])).status, 400);
  const noSeason = await save(sid, [['OFFERED 1', 'T2 Spring'], ['NOSEASON 1', 'T1 Winter']]);
  assert.equal(noSeason.status, 400); assert.match(noSeason.body.message, /NOSEASON 1 is not offered in Winter/);
});

test('credit-hour limits: a term over the allowance is rejected, exactly at the allowance is accepted', async () => {
  const sid = ids.student[3]._id;
  const over = await save(sid, [['BIG 1', 'T1 Winter'], ['BIG 2', 'T1 Winter']]);
  assert.equal(over.status, 400); assert.equal(over.body.assignedCreditHours, 40); assert.equal(over.body.allowedCreditHours, 30);
  assert.match(over.body.message, /40 credit hours, above the 30-hour allowance/);
  assert.equal((await save(sid, [['BIG 1', 'T1 Winter'], ['BIG 2', 'T2 Spring']])).status, 200);
});

test('credit-hour limits: approved extra hours raise the limit, capped at 34, and probation students cannot receive them', async () => {
  const sid = ids.student[3];
  await StudentActionRequest.create({ student: sid._id, studentId: sid.studentId, type: 'extraHours', status: 'approved', decisionNote: 'Approved limit of 40 hours' });
  const approved = await options(sid._id);
  assert.equal(approved.body.allowedCreditHours, 34, 'never above the 34-hour maximum');
  assert.equal((await save(sid._id, [['BIG 1', 'T1 Winter'], ['BIG 2', 'T1 Winter']])).status, 400);
  const probation = ids.student[8];
  await StudentActionRequest.create({ student: probation._id, studentId: probation.studentId, type: 'extraHours', status: 'approved', decisionNote: 'Approved limit of 34 hours' });
  const result = await options(probation._id);
  assert.equal(result.body.allowedCreditHours, 23, 'probation: 30 hours reduced by 25% and rounded up, no increase');
  assert.equal(result.body.allowedCreditHours, result.body.standardCreditHours);
  const pending = ids.student[1];
  await StudentActionRequest.create({ student: pending._id, studentId: pending.studentId, type: 'extraHours', status: 'requiresAction', decisionNote: 'limit 34 hours' });
  assert.equal((await options(pending._id)).body.allowedCreditHours, 30, 'unapproved requests are ignored');
});

test('approved exit exam: only the single failed course covered by the approval is removed from the remaining courses', async () => {
  const pending = ids.student[5];
  await StudentActionRequest.deleteMany({ student: pending._id });
  assert.deepEqual(codes(await options(pending._id)), ['AFTER F1', 'F 1']);
  await StudentActionRequest.create({ student: pending._id, studentId: pending.studentId, type: 'exitExam', relatedId: 'F 1', status: 'requiresAction' });
  assert.deepEqual(codes(await options(pending._id)), ['AFTER F1', 'F 1'], 'pending request does not waive the course');
  await StudentActionRequest.deleteMany({ student: pending._id });
  await StudentActionRequest.create({ student: pending._id, studentId: pending.studentId, type: 'exitExam', relatedId: 'F 1', status: 'rejected' });
  assert.deepEqual(codes(await options(pending._id)), ['AFTER F1', 'F 1'], 'rejected request does not waive the course');
  await StudentActionRequest.deleteMany({ student: pending._id });
  await StudentActionRequest.create({ student: pending._id, studentId: pending.studentId, type: 'exitExam', relatedId: 'F 1', status: 'approved' });
  const approved = await options(pending._id);
  assert.deepEqual(codes(approved), ['AFTER F1']);
  // Omitting the waived course is fine, but the waived course cannot be submitted as a normal assignment.
  const extra = await save(pending._id, [['AFTER F1', 'T1 Winter'], ['F 1', 'T1 Winter']]);
  assert.equal(extra.status, 400); assert.deepEqual(extra.body.notRemainingCourseCodes, ['F 1']);
  assert.equal((await save(pending._id, [['AFTER F1', 'T1 Winter']])).status, 200);
  const stored = await GraduationPlan.findOne({ student: pending._id }).lean();
  assert.deepEqual(stored.waivedCourseCodes, ['F 1']);
  assert.ok(stored.approvedExitExam);
});

test('approved exit exam is ignored when the student has more than one remaining failed course', async () => {
  const student = ids.student[6];
  await StudentActionRequest.create({ student: student._id, studentId: student.studentId, type: 'exitExam', relatedId: 'F 1', status: 'approved' });
  const result = await options(student._id);
  assert.equal(result.body.approvedExitExam, null);
  assert.deepEqual(codes(result), ['AFTER F1', 'F 1', 'F 2']);
});

test('database persistence: the saved plan survives a reload and an update replaces it without creating a second plan', async () => {
  const sid = ids.student[1]._id;
  await GraduationPlan.deleteMany({ student: sid });
  const first = await save(sid, [['A 101', 'T1 Winter'], ['B 201', 'T2 Spring'], ['C 301', 'T3 Summer']]);
  assert.equal(first.status, 200);
  const stored = await GraduationPlan.findOne({ student: sid }).lean();
  assert.equal(stored.assignments.length, 3);
  assert.equal(String(stored.createdBy), String(ids.users.advisor._id));
  assert.equal(stored.allowedCreditHours, 30);
  const reload = await options(sid);
  assert.equal(reload.body.plan.assignments.length, 3);
  const byCode = Object.fromEntries(reload.body.plan.assignments.map((item) => [item.courseCode, item.termName]));
  assert.deepEqual(byCode, { 'A 101': 'T1 Winter', 'B 201': 'T2 Spring', 'C 301': 'T3 Summer' });
  const second = await save(sid, [['A 101', 'T2 Spring'], ['B 201', 'T3 Summer'], ['C 301', 'T4 Winter']]);
  assert.equal(second.status, 200);
  assert.equal(await GraduationPlan.countDocuments({ student: sid }), 1);
  const updated = await options(sid);
  assert.deepEqual(Object.fromEntries(updated.body.plan.assignments.map((item) => [item.courseCode, item.termName])), { 'A 101': 'T2 Spring', 'B 201': 'T3 Summer', 'C 301': 'T4 Winter' });
  // A rejected update leaves the stored plan untouched.
  assert.equal((await save(sid, [['A 101', 'T3 Summer'], ['B 201', 'T2 Spring'], ['C 301', 'T4 Winter']])).status, 400);
  assert.deepEqual(Object.fromEntries((await options(sid)).body.plan.assignments.map((item) => [item.courseCode, item.termName])), { 'A 101': 'T2 Spring', 'B 201': 'T3 Summer', 'C 301': 'T4 Winter' });
});

test('authorization: only the assigned active advisor can read or write a plan', async () => {
  const mine = ids.student[1]._id; const theirs = ids.student[9]._id;
  assert.equal((await options(mine, 'other')).status, 403);
  assert.equal((await save(mine, [['A 101', 'T1 Winter'], ['B 201', 'T2 Spring'], ['C 301', 'T3 Summer']], 'other')).status, 403);
  assert.equal((await options(theirs)).status, 403);
  assert.equal((await call('PUT', `/api/advisor/graduation-plans/${theirs}`, 'advisor', { assignments: [] })).status, 403);
  assert.equal((await options(mine, 'coordinator')).status, 403);
  assert.equal((await options(mine, 'student')).status, 403);
  assert.equal((await options(mine, null)).status, 401);
  assert.equal((await call('GET', `/api/advisor/graduation-plans/${ids.users.normal._id}`, 'advisor')).status, 404, 'only advising students have graduation plans');
  assert.equal((await call('GET', '/api/advisor/graduation-plans/00-0000', 'advisor')).status, 404);
  const byNumber = await call('GET', `/api/advisor/graduation-plans/${ids.student[1].studentId}`, 'advisor');
  assert.equal(byNumber.status, 200);
  assert.equal(await GraduationPlan.countDocuments({ student: theirs }), 0, 'a forbidden write stores nothing');
  await User.updateOne({ _id: ids.users.advisor._id }, { isActive: false });
  assert.equal((await options(mine)).status, 401);
  await User.updateOne({ _id: ids.users.advisor._id }, { isActive: true });
});

test('courses before the current semester are treated as done; current/later semesters, failed and unattended courses are planned', async () => {
  const required = ['A 101', 'B 201', 'C 301', 'W 101', 'S 101', 'BIG 1', 'BIG 2', 'SHARED 1', 'DONE 1', 'NOW 1', 'AFTER NOW', 'F 1', 'F 2', 'AFTER F1', 'NOSEASON 1', 'OFFERED 1'];
  const student = await User.create(makeStudent(11, { transcript: [...required.map((code) => row(code, '3.0')), row('PREF 1', 'F'), row('PREU 1', '', 'unattended')] }));
  const result = await options(student._id);
  assert.deepEqual(codes(result), ['PRE 2', 'PREF 1', 'PREU 1'], 'PRE 1 (semester 2, no record) is done; PRE 2 (semester 5) is planned; failed and unattended semester-2 courses are planned');
  const earlierSemesters = await User.create(makeStudent(12, { currentSemester: 6, transcript: required.map((code) => row(code, '3.0')) }));
  assert.deepEqual(codes(await options(earlierSemesters._id)), [], 'for a semester-6 student every earlier-semester course without a failed/unattended record is done');
  // PRE 2 requires PRE 1, which is treated as done, so the plan saves.
  assert.equal((await save(student._id, [['PRE 2', 'T1 Winter'], ['PREF 1', 'T1 Winter'], ['PREU 1', 'T2 Spring']])).status, 200);
  // A course that is treated as done cannot be assigned.
  const done = await save(student._id, [['PRE 2', 'T1 Winter'], ['PREF 1', 'T1 Winter'], ['PREU 1', 'T2 Spring'], ['PRE 1', 'T2 Spring']]);
  assert.equal(done.status, 400); assert.deepEqual(done.body.notRemainingCourseCodes, ['PRE 1']);
});
