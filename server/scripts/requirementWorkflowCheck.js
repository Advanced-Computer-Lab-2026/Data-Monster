// Exercises the live API using only the dedicated 61-2406 workflow fixtures.
// Reseeds the fixture at the end so decisions and wallet changes are repeatable.
const assert = require('node:assert/strict');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const seedRequirementWorkflowFixtures = require('../seedRequirementWorkflowFixtures');
const AcademicTerm = require('../models/AcademicTerm');

dotenv.config();
const base = (process.env.API_BASE_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');
const ids = {
  paidWallet: '6ac122b7d74b0a6c480cde01',
  deferred: '6ac122b7d74b0a6c480cde03',
  awaiting: '6ac122b7d74b0a6c480cde04',
  refundAction: '6ac122b7d74b0a6c480cdef1',
  cancelAction: '6ac122b7d74b0a6c480cdef2',
  rejectedSlot: '6ac122b7d74b0a6c480cde94',
  safeSlotChange: '6ac122b7d74b0a6c480cde91'
};

async function request(path, token, options = {}) {
  const url = `${base}${path}`;
  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: { ...(options.body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...options.headers },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
  } catch (error) {
    const cause = error.cause?.code || error.cause?.message || error.message;
    throw new Error(`Cannot reach ${url} (${cause}). Start the backend in another terminal, then rerun this check.`);
  }
  const type = response.headers.get('content-type') || '';
  return { status: response.status, data: type.includes('json') ? await response.json() : await response.text() };
}

async function login(email) {
  const result = await request('/api/auth/login', null, { method: 'POST', body: { email, password: 'password123' } });
  assert.equal(result.status, 200, `Login failed for ${email}: ${result.status}`);
  return result.data.token;
}

async function run() {
  const coordinator = await login('nour.elmasry@guc.edu.eg');
  const student = await login('omar.requirements.fixture@student.guc.edu.eg');
  const summary = [];

  const records = await request('/api/coordinator/extra-hours-financial-records?search=61-2406&pageSize=100', coordinator);
  assert.equal(records.status, 200);
  assert.equal(records.data.count, 8);
  summary.push('97: eight settlement states are visible');
  const history = await request(`/api/students/extra-hours/${ids.deferred}/history`, student);
  assert.equal(history.status, 200);
  assert.equal(history.data.request.settlementOption, 'deferred');
  assert.equal(history.data.request.paymentStatus, 'Deferred to Next Installment');
  assert.ok(history.data.request.history.length >= 1);
  const paidHistory = await request(`/api/students/extra-hours/${ids.paidWallet}/history`, student);
  assert.equal(paidHistory.status, 200);
  assert.equal(paidHistory.data.request.settlementOption, 'wallet');
  assert.equal(paidHistory.data.request.paymentStatus, 'Paid');
  const filtered = await request('/api/coordinator/extra-hours-financial-records?search=61-2406&status=Failed', coordinator);
  assert.equal(filtered.status, 200);
  assert.equal(filtered.data.count, 1);

  const csv = await request('/api/coordinator/extra-hours-financial-records/export?search=61-2406', coordinator);
  assert.equal(csv.status, 200);
  assert.match(csv.data, /Student ID.*Request ID/s);
  assert.match(csv.data, /61-2406/);
  assert.match(csv.data, /DEFERRED-REQ2406/);
  assert.equal(csv.data.split(/\r?\n/).filter(Boolean).length, 9, 'CSV should contain one header and all eight filtered records');
  summary.push('127: filtered CSV export includes all fixture records');

  const staffRequests = await request('/api/schedules/advising-slot-change-requests?search=61-2406', coordinator);
  assert.equal(staffRequests.status, 200);
  const pending = staffRequests.data.requests.find((item) => String(item.id) === ids.safeSlotChange);
  const reject = staffRequests.data.requests.find((item) => String(item.id) === ids.rejectedSlot);
  assert.ok(pending && reject, 'pending approve/reject slot-change fixtures were not found');
  const alternatives = await request(`/api/schedules/advising/61-2406/slot-change-requests/${ids.safeSlotChange}/alternatives`, coordinator);
  assert.equal(alternatives.status, 200);
  const safe = alternatives.data.alternatives.find((item) => item.groupNumber === 'REQ48-OPEN');
  const conflict = alternatives.data.alternatives.find((item) => item.groupNumber === 'REQ48-CONFLICT');
  assert.ok(safe?.available, 'safe replacement should have capacity and no clash');
  assert.equal(conflict?.available, false, 'clashing replacement must be unavailable');
  const noChoice = await request(`/api/schedules/advising/61-2406/slot-change-requests/${ids.safeSlotChange}/decision`, coordinator, { method: 'PATCH', body: { decision: 'approved' } });
  assert.equal(noChoice.status, 400, 'approval without an exact replacement must be rejected');
  const clash = await request(`/api/schedules/advising/61-2406/slot-change-requests/${ids.safeSlotChange}/decision`, coordinator, { method: 'PATCH', body: { decision: 'approved', replacementSlotId: conflict.id } });
  assert.equal(clash.status, 409, 'a replacement that clashes must be rejected');
  const approved = await request(`/api/schedules/advising/61-2406/slot-change-requests/${ids.safeSlotChange}/decision`, coordinator, { method: 'PATCH', body: { decision: 'approved', replacementSlotId: safe.id } });
  assert.equal(approved.status, 200, `safe slot approval failed: ${approved.data.message || approved.status}`);
  const rejected = await request(`/api/schedules/advising/61-2406/slot-change-requests/${ids.rejectedSlot}/decision`, coordinator, { method: 'PATCH', body: { decision: 'rejected' } });
  assert.equal(rejected.status, 200, 'rejection without a response note should succeed');
  summary.push('48: conflict/capacity checks, exact-slot approval, optional-note rejection');

  for (const [actionId, expected] of [[ids.refundAction, 'Refunded'], [ids.cancelAction, 'Cancelled']]) {
    const decision = await request(`/api/coordinator/action-requests/${actionId}/decision`, coordinator, { method: 'PATCH', body: { decision: 'approved', note: 'API workflow check' } });
    assert.equal(decision.status, 200, `financial decision failed: ${decision.data.message || decision.status}`);
    const repeat = await request(`/api/coordinator/action-requests/${actionId}/decision`, coordinator, { method: 'PATCH', body: { decision: 'approved' } });
    assert.equal(repeat.status, 404, 'a completed financial decision must not run twice');
    summary.push(`102: ${expected.toLowerCase()} is recorded once`);
  }
  for (const type of ['financialReversal', 'deferredCharge']) {
    const invalid = await request('/api/students/action-requests/me', student, { method: 'POST', body: { type, relatedId: ids.awaiting, details: 'Ineligible fixture check' } });
    assert.equal(invalid.status, 409, `${type} should reject an ineligible unsettled charge`);
  }

  const wallet = await request('/api/auth/wallet', student);
  assert.equal(wallet.status, 200);
  assert.equal(wallet.data.balance, 1500, 'wallet refund should credit the refunded amount once');
  summary.push('102: ineligible charges are blocked and wallet balance reflects one refund');
  return summary;
}

(async () => {
  let failure;
  try {
    const summary = await run();
    console.log(`Requirement workflow API checks passed:\n- ${summary.join('\n- ')}`);
  } catch (error) {
    failure = error;
    console.error('Requirement workflow API checks failed:', error.message);
  } finally {
    try {
      if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing; unable to restore the fixture state.');
      await mongoose.connect(process.env.MONGO_URI);
      const term = await AcademicTerm.findOne({ name: 'Winter 2027' });
      await seedRequirementWorkflowFixtures(term);
      console.log('Workflow fixtures restored to their initial state.');
    } catch (error) {
      failure = failure || error;
      console.error('Unable to restore workflow fixtures:', error.message);
    } finally { await mongoose.disconnect(); }
    if (failure) process.exitCode = 1;
  }
})();
