// Repeatable test data for Requirements 48, 97, 102, and 127.
// Run after seed:all. Only the dedicated 61-2406 fixture and fixed TEST IDs are touched.
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const AcademicTerm = require('./models/AcademicTerm');
const Course = require('./models/Course');
const User = require('./models/User');
const CourseOffering = require('./models/CourseOffering');
const StudentActionRequest = require('./models/StudentActionRequest');
const StudentSchedule = require('./models/StudentSchedule');
const WalletTransaction = require('./models/WalletTransaction');
const seedUsers = require('./data/users');

dotenv.config();

const ids = {
  paidWallet: '6ac122b7d74b0a6c480cde01',
  paidGateway: '6ac122b7d74b0a6c480cde02',
  deferred: '6ac122b7d74b0a6c480cde03',
  awaiting: '6ac122b7d74b0a6c480cde04',
  failed: '6ac122b7d74b0a6c480cde05',
  cancelled: '6ac122b7d74b0a6c480cde06',
  refunded: '6ac122b7d74b0a6c480cde07',
  deferredCancelled: '6ac122b7d74b0a6c480cde08',
  refundAction: '6ac122b7d74b0a6c480cdef1',
  cancelAction: '6ac122b7d74b0a6c480cdef2',
  refundedAction: '6ac122b7d74b0a6c480cdef3',
  deferredCancelledAction: '6ac122b7d74b0a6c480cdef4',
  walletOpening: '6ac122b7d74b0a6c480cdef5',
  walletPayment: '6ac122b7d74b0a6c480cdef6'
};

const at = (day) => new Date(`2026-10-${String(day).padStart(2, '0')}T12:00:00.000Z`);

async function seedRequirementWorkflowFixtures() {
  const fixtureUser = seedUsers.find((user) => user.studentId === '61-2406');
  if (!fixtureUser) throw new Error('The 61-2406 fixture account is missing from data/users.js.');
  const student = await User.findOneAndUpdate({ studentId: '61-2406' }, { $set: fixtureUser }, { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true });
  const advisor = await User.findOne({ email: 'salma.hassan@guc.edu.eg', role: 'advisor' });
  const winter = await AcademicTerm.findOne({ name: 'Winter 2027' });
  const sourceStudent = await User.findOne({ studentId: '61-2101', role: 'advisingStudent' });
  if (!student || !advisor || !winter || !sourceStudent) throw new Error('Run npm run seed:all first; workflow fixture account or schedule baseline is missing.');

  const sourceSchedule = await StudentSchedule.findOne({ student: sourceStudent._id, term: winter._id, scheduleType: 'advising' }).lean();
  if (!sourceSchedule?.entries?.length) throw new Error('The 61-2101 Winter 2027 schedule fixture has no teaching groups to copy.');
  const entries = sourceSchedule.entries.map(({ course, offering, slot }) => ({ course, offering, slot }));
  const changedEntry = entries[0];
  const offering = await CourseOffering.findById(changedEntry.offering);
  const courseCode = (await Course.findById(changedEntry.course).select('code').lean())?.code;
  const currentSlot = offering?.slots.id(changedEntry.slot);
  if (!offering || !currentSlot || !courseCode) throw new Error('Unable to resolve the slot-change fixture course and offering.');
  const clashEntry = entries.find((entry) => String(entry.course) !== String(changedEntry.course));
  const clashOffering = clashEntry && await CourseOffering.findById(clashEntry.offering);
  const clashSlot = clashOffering?.slots.id(clashEntry?.slot);
  if (!clashSlot) throw new Error('Unable to find a second schedule entry for the slot-conflict fixture.');

  const ensureSlot = (groupNumber, source) => {
    const room = groupNumber === 'REQ48-OPEN' ? 'D2.308' : 'D2.309';
    let slot = offering.slots.find((item) => item.groupNumber === groupNumber);
    if (!slot) {
      offering.slots.push({ type: currentSlot.type, groupNumber, day: source.day, startTime: source.startTime, endTime: source.endTime, room, maximumCapacity: 20, assignedStudentCount: 0 });
      slot = offering.slots.at(-1);
    } else Object.assign(slot, { type: currentSlot.type, day: source.day, startTime: source.startTime, endTime: source.endTime, room, maximumCapacity: 20, assignedStudentCount: 0 });
    return slot._id;
  };
  const openSlotId = ensureSlot('REQ48-OPEN', { day: 'Saturday', startTime: '22:00', endTime: '23:00' });
  const conflictSlotId = ensureSlot('REQ48-CONFLICT', clashSlot);
  await offering.save();

  const slotRequests = [
    { _id: new mongoose.Types.ObjectId('6ac122b7d74b0a6c480cde91'), course: changedEntry.course, offering: offering._id, slot: changedEntry.slot, componentType: currentSlot.type, status: 'pending', requestedAt: at(5), preferenceNote: 'Fixture: approve and choose REQ48-OPEN.' },
    { _id: new mongoose.Types.ObjectId('6ac122b7d74b0a6c480cde94'), course: clashEntry.course, offering: clashEntry.offering, slot: clashEntry.slot, componentType: clashSlot.type, status: 'pending', requestedAt: at(4), preferenceNote: 'Fixture: reject without a response note.' },
    { _id: new mongoose.Types.ObjectId('6ac122b7d74b0a6c480cde92'), course: changedEntry.course, offering: offering._id, slot: changedEntry.slot, componentType: currentSlot.type, status: 'approved', requestedAt: at(3), respondedAt: at(4), respondedBy: { name: advisor.fullName, email: advisor.email, role: 'advisor' }, responseNote: 'Historical approved example.', replacementOffering: offering._id, replacementSlot: openSlotId },
    { _id: new mongoose.Types.ObjectId('6ac122b7d74b0a6c480cde93'), course: changedEntry.course, offering: offering._id, slot: changedEntry.slot, componentType: currentSlot.type, status: 'rejected', requestedAt: at(1), respondedAt: at(2), respondedBy: { name: advisor.fullName, email: advisor.email, role: 'advisor' }, responseNote: 'Historical rejected example.' }
  ];
  await StudentSchedule.findOneAndUpdate(
    { student: student._id, term: winter._id, scheduleType: 'advising' },
    { $set: { status: 'readyForStudentReview', entries, slotChangeRequests: slotRequests, blockingIssues: [] } },
    { upsert: true, returnDocument: 'after', runValidators: true }
  );

  // Maintain capacity counters for the copied schedule and the two unused alternatives.
  const touchedOfferings = new Set(entries.map((entry) => String(entry.offering)));
  touchedOfferings.add(String(offering._id));
  const allSchedules = await StudentSchedule.find({ term: winter._id }).select('entries').lean();
  const counts = new Map();
  for (const schedule of allSchedules) for (const entry of schedule.entries || []) {
    const key = `${entry.offering}:${entry.slot}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const offeringId of touchedOfferings) {
    const record = await CourseOffering.findById(offeringId);
    for (const slot of record.slots) slot.assignedStudentCount = counts.get(`${record._id}:${slot._id}`) || 0;
    await record.save();
  }

  const recordDefinitions = [
    ['paidWallet', 'Paid', 'wallet', 'WALLET-REQ2406', 1200, 3, 'Seed paid wallet record'],
    ['paidGateway', 'Paid', 'gateway', 'GATEWAY-REQ2406', 900, 2, 'Seed paid gateway record'],
    ['deferred', 'Deferred to Next Installment', 'deferred', 'DEFERRED-REQ2406', 800, 2, 'Seed open deferred charge'],
    ['awaiting', 'Awaiting Payment Choice', 'gateway', '', 700, 2, 'Seed awaiting-choice case'],
    ['failed', 'Failed', 'gateway', 'GATEWAY-FAILED-2406', 650, 1, 'Seed failed-payment case'],
    ['cancelled', 'Cancelled', 'gateway', 'GATEWAY-CANCELLED-2406', 500, 1, 'Seed cancelled-payment case'],
    ['refunded', 'Refunded', 'wallet', 'WALLET-REFUNDED-2406', 400, 1, 'Seed already-refunded case'],
    ['deferredCancelled', 'Cancelled', 'deferred', 'DEFERRED-CANCELLED-2406', 300, 1, 'Seed already-cancelled deferred case']
  ];
  const sourceIds = {};
  for (const [key, paymentStatus, settlementOption, reference, amount, hours, details] of recordDefinitions) {
    const sourceId = new mongoose.Types.ObjectId(ids[key]);
    sourceIds[key] = sourceId;
    const history = [{ status: paymentStatus, at: at(key === 'paidWallet' ? 8 : 9), reference, note: details }];
    const reversalAction = key === 'refunded' ? ids.refundedAction : key === 'deferredCancelled' ? ids.deferredCancelledAction : null;
    const reversal = reversalAction ? { requestId: new mongoose.Types.ObjectId(reversalAction), status: paymentStatus, at: at(10), byName: 'Fixture Coordinator', note: details } : undefined;
    if (reversal) history.push({ status: paymentStatus, at: at(10), reference, note: 'Fixture reversal history.' });
    const extraHours = { amount, totalCost: amount, approvedHours: hours, requestedAmount: hours, paymentStatus, settlementOption, transactionReference: settlementOption === 'deferred' ? undefined : reference || undefined, deferredChargeReference: settlementOption === 'deferred' ? reference : undefined, nextInstallment: settlementOption === 'deferred' ? 'Spring 2027 installment 1' : undefined, confirmationDate: at(10), history, courses: [{ course: changedEntry.course, courseCode, creditHours: hours, pricePerHour: amount / hours }], ...(reversal ? { reversal } : {}) };
    await StudentActionRequest.findOneAndUpdate(
      { _id: sourceId },
      { $set: { student: student._id, studentId: student.studentId, type: 'extraHours', status: ['Paid', 'Deferred to Next Installment', 'Refunded'].includes(paymentStatus) ? 'settled' : 'approved', details, decidedByName: 'Fixture Coordinator', decidedByEmail: 'nour.elmasry@guc.edu.eg', decidedByRole: 'coordinator', decidedAt: at(7), createdAt: at(6), extraHours } },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
    );
  }
  const actionRows = [
    [ids.refundAction, 'financialReversal', sourceIds.paidWallet, 'requiresAction', 'Fixture: refund the cancelled paid charge.'],
    [ids.cancelAction, 'deferredCharge', sourceIds.deferred, 'requiresAction', 'Fixture: remove the cancelled unpaid deferred charge.'],
    [ids.refundedAction, 'financialReversal', sourceIds.refunded, 'settled', 'Fixture: already refunded; repeat must be rejected.'],
    [ids.deferredCancelledAction, 'deferredCharge', sourceIds.deferredCancelled, 'settled', 'Fixture: already cancelled deferred charge.']
  ];
  for (const [actionId, type, sourceId, status, details] of actionRows) await StudentActionRequest.findOneAndUpdate(
    { _id: new mongoose.Types.ObjectId(actionId) },
    {
      $set: { student: student._id, studentId: student.studentId, type, relatedId: String(sourceId), details, status, ...(status === 'settled' ? { decidedByName: 'Fixture Coordinator', decidedByEmail: 'nour.elmasry@guc.edu.eg', decidedByRole: 'coordinator', decidedAt: at(10) } : {}) },
      ...(status === 'requiresAction' ? { $unset: { decisionNote: 1, decidedByName: 1, decidedByEmail: 1, decidedByRole: 1, decidedAt: 1 } } : {})
    },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );

  await WalletTransaction.deleteMany({ user: student._id, type: 'refund', relatedType: 'request', relatedId: { $in: [String(sourceIds.paidWallet), String(sourceIds.deferred)] } });
  const walletRows = [
    [ids.walletOpening, 'refund', 1500, 'fixture-opening-2406', 'Fixture opening wallet credit', 1500, at(1)],
    [ids.walletPayment, 'payment', 1200, 'WALLET-REQ2406', 'Paid extra-hours fixture', 300, at(8)]
  ];
  for (const [walletId, type, amount, relatedId, description, balanceAfter, createdAt] of walletRows) await WalletTransaction.findOneAndUpdate(
    { _id: new mongoose.Types.ObjectId(walletId) },
    { $set: { user: student._id, type, amount, relatedType: 'payment', relatedId, description, balanceAfter, createdAt } },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );

  return { studentId: student.studentId, paymentCases: recordDefinitions.length, pendingDecisions: 2, slotChangeCases: slotRequests.length, safeAlternative: String(openSlotId), conflictingAlternative: String(conflictSlotId) };
}

if (require.main === module) {
  (async () => {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing from server/.env');
    await mongoose.connect(process.env.MONGO_URI);
    const term = await AcademicTerm.findOne({ name: 'Winter 2027' });
    if (!term) throw new Error('Run npm run seed:all first to create Winter 2027.');
    const result = await seedRequirementWorkflowFixtures(term);
    console.log(`Requirement workflow fixtures upserted: ${JSON.stringify(result)}.`);
  })().catch((error) => { console.error('Requirement workflow fixture seeding failed:', error.message); process.exitCode = 1; }).finally(async () => { await mongoose.disconnect(); });
}

module.exports = seedRequirementWorkflowFixtures;
