// Requirements 65-67 integration tests. Uses only the isolated local database below.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const StudentSchedule = require('../models/StudentSchedule');
const StudentActionRequest = require('../models/StudentActionRequest');
const coordinatorRoutes = require('../routes/coordinatorRoutes');
const { createAccessToken } = require('../utils/authToken');

const uri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/mandatory_removal_requests_test';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) throw new Error('Mandatory-removal tests only run against a local database (TEST_MONGO_URI)');
let server; let base; const tokens = {};

const call = async (path, user = 'coordinator') => {
  const response = await fetch(`${base}${path}`, { headers: user ? { Authorization: `Bearer ${tokens[user]}` } : {} });
  return { status: response.status, body: await response.json().catch(() => ({})) };
};
const decide = async (requestId, body, user = 'coordinator') => {
  const response = await fetch(`${base}/api/coordinator/action-requests/${requestId}/decision`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${tokens[user]}` } : {}) }, body: JSON.stringify(body)
  });
  return { status: response.status, body: await response.json().catch(() => ({})) };
};

test.before(async () => {
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  const app = express(); app.use(express.json()); app.use('/api/coordinator', coordinatorRoutes);
  server = http.createServer(app); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  const [coordinator, advisorOne, advisorTwo, advisorThree, studentOne, studentTwo] = await Promise.all([
    User.create({ fullName: 'Coordinator', email: 'coord@guc.edu.eg', password: 'x', role: 'coordinator' }),
    User.create({ fullName: 'Mona Advisor', email: 'mona@guc.edu.eg', password: 'x', role: 'advisor' }),
    User.create({ fullName: 'Omar Advisor', email: 'omar@guc.edu.eg', password: 'x', role: 'advisor' }),
    User.create({ fullName: 'No Requests Advisor', email: 'none@guc.edu.eg', password: 'x', role: 'advisor' }),
    User.create({ fullName: 'Student One', email: 's1@student.guc.edu.eg', password: 'x', role: 'advisingStudent', studentId: '61-1001' }),
    User.create({ fullName: 'Student Two', email: 's2@student.guc.edu.eg', password: 'x', role: 'advisingStudent', studentId: '61-1002' })
  ]);
  const [courseOne, courseTwo] = await Promise.all([
    Course.create({ code: 'CSEN 101', name: 'Intro CS', creditHours: 3, major: 'CS', faculty: 'MET' }),
    Course.create({ code: 'DMET 202', name: 'Digital Media', creditHours: 3, major: 'DMET', faculty: 'MET' })
  ]);
  for (const [key, user] of Object.entries({ coordinator, advisor: advisorOne })) tokens[key] = createAccessToken(user);
  await StudentActionRequest.create([
    { student: studentOne._id, studentId: studentOne.studentId, type: 'mandatoryCourseRemoval', status: 'requiresAction', details: 'First request', createdAt: new Date('2026-09-10T12:00:00Z'), requestedBy: { name: advisorOne.fullName, email: advisorOne.email, role: 'advisor' }, mandatoryCourseRemoval: { course: courseOne._id, courseCode: courseOne.code, reasonType: 'firstMakeup' } },
    { student: studentTwo._id, studentId: studentTwo.studentId, type: 'mandatoryCourseRemoval', status: 'approved', details: 'Second request', createdAt: new Date('2026-10-10T12:00:00Z'), requestedBy: { name: advisorTwo.fullName, email: advisorTwo.email, role: 'advisor' }, mandatoryCourseRemoval: { course: courseTwo._id, courseCode: courseTwo.code, reasonType: 'over157Hours' } },
    { student: studentTwo._id, studentId: studentTwo.studentId, type: 'mandatoryCourseRemoval', status: 'rejected', details: 'Third request', createdAt: new Date('2026-10-15T12:00:00Z'), requestedBy: { name: advisorOne.fullName, email: advisorOne.email, role: 'advisor' }, mandatoryCourseRemoval: { course: courseTwo._id, courseCode: courseTwo.code, reasonType: 'restrictedPair' } }
  ]);
});

test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await new Promise((resolve) => server.close(resolve));
});

test('coordinator lists mandatory-course removal requests and advisor options', async () => {
  const result = await call('/api/coordinator/mandatory-course-removals');
  assert.equal(result.status, 200);
  assert.equal(result.body.count, 3);
  assert.equal(result.body.requests.length, 3);
  assert.ok(result.body.requests[0].mandatoryCourseRemoval.course.code);
  assert.deepEqual(result.body.advisors.map((item) => item.email).sort(), ['mona@guc.edu.eg', 'none@guc.edu.eg', 'omar@guc.edu.eg']);
});

test('search matches student ID, course code, advisor name, and advisor GUC email', async () => {
  for (const [term, expectedCount] of [['61-1001', 1], ['CSEN 101', 1], ['Mona Advisor', 2], ['omar@guc.edu.eg', 1]]) {
    const result = await call(`/api/coordinator/mandatory-course-removals?search=${encodeURIComponent(term)}`);
    assert.equal(result.status, 200, term);
    assert.equal(result.body.count, expectedCount, term);
  }
});

test('advisor, status, and submission date filters combine; empty matches return an empty list', async () => {
  const result = await call('/api/coordinator/mandatory-course-removals?advisor=mona%40guc.edu.eg&status=rejected&date=2026-10-15');
  assert.equal(result.status, 200);
  assert.equal(result.body.count, 1);
  assert.equal(result.body.requests[0].studentId, '61-1002');
  const empty = await call('/api/coordinator/mandatory-course-removals?search=missing');
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.requests, []);
});

test('invalid filters are rejected and non-coordinators cannot view the coordinator list', async () => {
  assert.equal((await call('/api/coordinator/mandatory-course-removals?status=unknown')).status, 400);
  assert.equal((await call('/api/coordinator/mandatory-course-removals?advisor=not-an-email')).status, 400);
  assert.equal((await call('/api/coordinator/mandatory-course-removals?date=2026-02-31')).status, 400);
  assert.equal((await call('/api/coordinator/mandatory-course-removals', 'advisor')).status, 403);
  assert.equal((await call('/api/coordinator/mandatory-course-removals', '')).status, 401);
});

test('coordinator decisions save notes; approval removes mandatory courses from unprocessed advising schedules only', async () => {
  const approvedRequest = await StudentActionRequest.findOne({ type: 'mandatoryCourseRemoval', details: 'First request' });
  assert.equal((await decide(approvedRequest._id, { decision: 'approved', note: true })).status, 400);
  assert.equal((await decide(approvedRequest._id, { decision: 'approved', note: 'x'.repeat(1001) })).status, 400);

  const term = new mongoose.Types.ObjectId();
  const offering = new mongoose.Types.ObjectId();
  const slot = new mongoose.Types.ObjectId();
  const advisingDraft = await StudentSchedule.create({ student: approvedRequest.student, term, scheduleType: 'advising', status: 'draft', mandatoryCourses: [approvedRequest.mandatoryCourseRemoval.course], entries: [{ course: approvedRequest.mandatoryCourseRemoval.course, offering, slot }] });
  const advisingReview = await StudentSchedule.create({ student: approvedRequest.student, term, scheduleType: 'advising', status: 'readyForStudentReview', mandatoryCourses: [approvedRequest.mandatoryCourseRemoval.course], entries: [{ course: approvedRequest.mandatoryCourseRemoval.course, offering, slot }] });
  const processed = await StudentSchedule.create({ student: approvedRequest.student, term, scheduleType: 'advising', status: 'processed', mandatoryCourses: [approvedRequest.mandatoryCourseRemoval.course], entries: [{ course: approvedRequest.mandatoryCourseRemoval.course, offering, slot }] });
  const standard = await StudentSchedule.create({ student: approvedRequest.student, term, scheduleType: 'standard', status: 'draft', mandatoryCourses: [approvedRequest.mandatoryCourseRemoval.course], entries: [{ course: approvedRequest.mandatoryCourseRemoval.course, offering, slot }] });

  const approved = await decide(approvedRequest._id, { decision: 'approved', note: 'Removal approved after review.' });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.request.status, 'approved');
  assert.equal(approved.body.request.decisionNote, 'Removal approved after review.');
  for (const scheduleId of [advisingDraft._id, advisingReview._id]) {
    const schedule = await StudentSchedule.findById(scheduleId).lean();
    assert.equal(schedule.status, 'draft');
    assert.equal(schedule.mandatoryCourses.length, 0);
    assert.equal(schedule.entries.length, 0);
  }
  assert.equal((await StudentSchedule.findById(processed._id).lean()).mandatoryCourses.length, 1);
  assert.equal((await StudentSchedule.findById(standard._id).lean()).mandatoryCourses.length, 1);

  const rejectedRequest = await StudentActionRequest.create({
    student: approvedRequest.student, studentId: approvedRequest.studentId, type: 'mandatoryCourseRemoval', status: 'requiresAction',
    details: 'Request to reject', requestedBy: { name: 'Mona Advisor', email: 'mona@guc.edu.eg', role: 'advisor' },
    mandatoryCourseRemoval: { course: approvedRequest.mandatoryCourseRemoval.course, courseCode: 'CSEN 101', reasonType: 'firstMakeup' }
  });
  const rejectedSchedule = await StudentSchedule.create({ student: approvedRequest.student, term, scheduleType: 'advising', status: 'draft', mandatoryCourses: [approvedRequest.mandatoryCourseRemoval.course] });
  const rejected = await decide(rejectedRequest._id, { decision: 'rejected', note: 'The request does not meet the removal criteria.' });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.request.status, 'rejected');
  assert.equal(rejected.body.request.decisionNote, 'The request does not meet the removal criteria.');
  assert.equal((await StudentSchedule.findById(rejectedSchedule._id).lean()).mandatoryCourses.length, 1);
});
