const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const StudentActionRequest = require('../models/StudentActionRequest');
const adminRoutes = require('../routes/adminRoutes');
const coordinatorRoutes = require('../routes/coordinatorRoutes');
const { createAccessToken } = require('../utils/authToken');

const uri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/extra_hours_financial_records_test';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) throw new Error('Financial-record tests only run against a local database (TEST_MONGO_URI)');
let server; let base; const tokens = {};

const call = async (path, role, root = 'coordinator') => {
  const response = await fetch(`${base}/api/${root}${path}`, { headers: role ? { Authorization: `Bearer ${tokens[role]}` } : {} });
  return { status: response.status, body: await response.json().catch(() => ({})) };
};

test.before(async () => {
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  const app = express(); app.use('/api/admin', adminRoutes); app.use('/api/coordinator', coordinatorRoutes);
  server = http.createServer(app); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  const [coordinator, administrator, advisor, student] = await Promise.all([
    User.create({ fullName: 'Coordinator', email: 'coord@guc.edu.eg', password: 'x', role: 'coordinator' }),
    User.create({ fullName: 'Administrator', email: 'admin@guc.edu.eg', password: 'x', role: 'administrator' }),
    User.create({ fullName: 'Advisor', email: 'advisor@guc.edu.eg', password: 'x', role: 'advisor' }),
    User.create({ fullName: 'Student One', email: 'student@guc.edu.eg', password: 'x', role: 'advisingStudent', studentId: '61-1010' })
  ]);
  for (const [role, user] of Object.entries({ coordinator, administrator, advisor })) tokens[role] = createAccessToken(user);
  await StudentActionRequest.create([
    { student: student._id, studentId: student.studentId, type: 'extraHours', status: 'settled', decidedAt: new Date('2026-10-10T12:00:00Z'), extraHours: { amount: 1200, approvedHours: 3, paymentStatus: 'Paid', settlementOption: 'wallet', transactionReference: 'WALLET-101', confirmationDate: new Date('2026-10-10T12:00:00Z'), history: [{ status: 'Paid', reference: 'WALLET-101' }], courses: [{ courseCode: 'CSEN 101', creditHours: 3, pricePerHour: 400 }] } },
    { student: student._id, studentId: student.studentId, type: 'extraHours', status: 'approved', decidedAt: new Date('2026-10-20T12:00:00Z'), extraHours: { amount: 800, paymentStatus: 'Awaiting Payment Choice', settlementOption: 'gateway', confirmationDate: new Date('2026-10-20T12:00:00Z') } },
    { student: student._id, studentId: student.studentId, type: 'mandatoryCourseRemoval', status: 'approved' }
  ]);
});

test.after(async () => {
  if (mongoose.connection.readyState) { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); }
  if (server) await new Promise((resolve) => server.close(resolve));
});

test('coordinator and administrator can search, filter, paginate and open exact financial records', async () => {
  for (const [role, root] of [['coordinator', 'coordinator'], ['administrator', 'admin']]) {
    const list = await call('/extra-hours-financial-records?page=1&pageSize=1', role, root);
    assert.equal(list.status, 200);
    assert.equal(list.body.count, 2);
    assert.equal(list.body.records.length, 1);
    assert.equal(list.body.totalPages, 2);

    const searched = await call('/extra-hours-financial-records?search=WALLET-101&status=Paid&settlementOption=wallet&from=2026-10-10&to=2026-10-10', role, root);
    assert.equal(searched.status, 200);
    assert.equal(searched.body.count, 1);
    assert.equal(searched.body.records[0].reference, 'WALLET-101');

    const details = await call(`/extra-hours-financial-records/${searched.body.records[0].id}`, role, root);
    assert.equal(details.status, 200);
    assert.equal(details.body.record.student.studentId, '61-1010');
    assert.equal(details.body.record.extraHours.courses[0].courseCode, 'CSEN 101');
  }
});

test('financial record APIs reject unauthorized roles, missing tokens, invalid paging and invalid IDs', async () => {
  assert.equal((await call('/extra-hours-financial-records', 'advisor')).status, 403);
  assert.equal((await call('/extra-hours-financial-records', null)).status, 401);
  assert.equal((await call('/extra-hours-financial-records?pageSize=101', 'coordinator')).status, 400);
  assert.equal((await call('/extra-hours-financial-records?from=2026-02-31', 'coordinator')).status, 400);
  assert.equal((await call('/extra-hours-financial-records/not-an-object-id', 'coordinator')).status, 400);
  assert.equal((await call('/extra-hours-financial-records', 'administrator', 'coordinator')).status, 403);
});
