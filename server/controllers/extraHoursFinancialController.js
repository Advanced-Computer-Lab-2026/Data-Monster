const StudentActionRequest = require('../models/StudentActionRequest');
const mongoose = require('mongoose');
const WalletTransaction = require('../models/WalletTransaction');
const StudentSchedule = require('../models/StudentSchedule');
const { notifyUser } = require('../services/notifications');
const User = require('../models/User');

function csvCell(value) {
  const text = value == null ? '' : value instanceof Date ? value.toISOString() : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

async function filteredFinancialRows(query) {
  const { search = '', from = '', to = '', settlementOption = '', status = '' } = query;
  const allowedOptions = ['wallet', 'gateway', 'deferred'];
  const allowedStatuses = ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded', 'Not settled'];
  if (settlementOption && !allowedOptions.includes(settlementOption)) return { error: 'Invalid settlement option' };
  if (status && !allowedStatuses.includes(status)) return { error: 'Invalid settlement status' };
  const date = (value, end = false) => {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}Z`);
    return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? false : parsed;
  };
  const start = date(from); const finish = date(to, true);
  if (start === false || finish === false || (start && finish && start > finish)) return { error: 'Provide a valid date range' };
  const docs = await StudentActionRequest.find({ type: 'extraHours' }).populate('student', 'fullName studentId').sort({ 'extraHours.confirmationDate': -1, createdAt: -1 }).lean();
  const q = String(search).trim().toLowerCase();
  const rows = docs.filter((request) => {
    const x = request.extraHours || {};
    const recordStatus = x.paymentStatus || (['approved', 'settled'].includes(request.status) ? 'Awaiting Payment Choice' : 'Not settled');
    const option = x.settlementOption || '';
    const ref = x.transactionReference || x.deferredChargeReference || '';
    const recordDate = x.confirmationDate || request.decidedAt || request.createdAt;
    return (!settlementOption || option === settlementOption) && (!status || recordStatus === status)
      && (!start || new Date(recordDate) >= start) && (!finish || new Date(recordDate) <= finish)
      && (!q || [request.student?.studentId, String(request._id), ref].some((value) => String(value || '').toLowerCase().includes(q)));
  }).map((request) => {
    const x = request.extraHours || {};
    return { id: String(request._id), student: request.student, requestId: String(request._id), amount: Number(x.amount || 0), settlementOption: x.settlementOption || '—', reference: x.transactionReference || x.deferredChargeReference || '—', date: x.confirmationDate || request.decidedAt || request.createdAt, status: x.paymentStatus || (['approved', 'settled'].includes(request.status) ? 'Awaiting Payment Choice' : 'Not settled'), installment: x.nextInstallment || null, decisionNote: request.decisionNote || '' };
  });
  return { rows };
}

// Req 98–100: coordinator financial ledger, searched and filtered before returning records.
exports.listExtraHoursFinancialRecords = async (req, res) => {
  const page = Number.parseInt(req.query.page, 10) || 1;
  const pageSize = Number.parseInt(req.query.pageSize, 10) || 25;
  if (page < 1 || pageSize < 1 || pageSize > 100) return res.status(400).json({ message: 'Page must be positive and page size must be between 1 and 100' });
  try {
    const { rows, error } = await filteredFinancialRows(req.query);
    if (error) return res.status(400).json({ message: error });
    const offset = (page - 1) * pageSize;
    res.json({ count: rows.length, page, pageSize, totalPages: Math.ceil(rows.length / pageSize), records: rows.slice(offset, offset + pageSize) });
  } catch { res.status(500).json({ message: 'Unable to load extra-hours financial records' }); }
};

// Req 127: export every matching row, using the same filters as the ledger.
exports.exportExtraHoursFinancialRecords = async (req, res) => {
  try {
    const { rows, error } = await filteredFinancialRows(req.query);
    if (error) return res.status(400).json({ message: error });
    const columns = ['Student name', 'Student ID', 'Request ID', 'Amount (EGP)', 'Settlement option', 'Reference', 'Date', 'Status', 'Installment'];
    const lines = [columns, ...rows.map((row) => [row.student?.fullName, row.student?.studentId, row.requestId, row.amount, row.settlementOption, row.reference, row.date, row.status, row.installment])];
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="extra-hours-financial-records.csv"' });
    res.send(`\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}`);
  } catch { res.status(500).json({ message: 'Unable to export extra-hours financial records' }); }
};

// Req 102: resolve an approved student reversal request exactly once.
exports.applyExtraHoursReversal = async ({ actionRequest, actor, note }) => {
  const sourceId = actionRequest.relatedId;
  if (!mongoose.isValidObjectId(sourceId)) return { status: 400, error: 'A valid extra-hours request reference is required' };
  const expected = actionRequest.type === 'financialReversal' ? 'Paid' : 'Deferred to Next Installment';
  const resultStatus = actionRequest.type === 'financialReversal' ? 'Refunded' : 'Cancelled';
  const session = await mongoose.startSession();
  let student; let reversedAmount = 0;
  try {
    await session.withTransaction(async () => {
      const source = await StudentActionRequest.findOne({ _id: sourceId, student: actionRequest.student._id || actionRequest.student, type: 'extraHours', 'extraHours.paymentStatus': expected, 'extraHours.reversal': { $exists: false } }).session(session);
      if (!source) throw Object.assign(new Error(`The extra-hours charge is no longer eligible for ${resultStatus.toLowerCase()}`), { status: 409 });
      const reversalAt = new Date();
      if (resultStatus === 'Refunded') {
        const priorRefund = await WalletTransaction.exists({ user: source.student, type: 'refund', relatedType: 'request', relatedId: String(source._id) }).session(session);
        if (priorRefund) throw Object.assign(new Error('This payment has already been refunded'), { status: 409 });
        const last = await WalletTransaction.findOne({ user: source.student }).sort({ createdAt: -1, _id: -1 }).session(session).lean();
        reversedAmount = Number(source.extraHours.amount || 0);
        const balance = Number(last?.balanceAfter || 0) + reversedAmount;
        await WalletTransaction.create([{ user: source.student, type: 'refund', amount: reversedAmount, relatedType: 'request', relatedId: String(source._id), description: `Refund for cancelled extra-hours request ${source._id}`, balanceAfter: balance }], { session });
      }
      source.extraHours.paymentStatus = resultStatus;
      source.extraHours.reversal = { requestId: actionRequest._id, status: resultStatus, at: reversalAt, byName: actor.fullName, note: note || '' };
      source.extraHours.history.push({ status: resultStatus, at: reversalAt, reference: resultStatus === 'Refunded' ? `REFUND-${source._id}` : source.extraHours.deferredChargeReference, note: note || `Reversed by ${actor.fullName}` });
      await source.save({ session });
      const courseIds = (source.extraHours.courses || []).map((item) => item.course).filter(Boolean);
      if (courseIds.length) await StudentSchedule.updateMany(
        { student: source.student, scheduleType: 'advising', status: { $ne: 'processed' }, $or: [{ additionalCourseIds: { $in: courseIds } }, { pendingCourseIds: { $in: courseIds } }] },
        { $pull: { additionalCourseIds: { $in: courseIds }, pendingCourseIds: { $in: courseIds } }, $set: { additionalCoursesApprovalStatus: 'notRequired', status: 'draft', reviewedAt: null, reviewedBy: null } },
        { session }
      );
      student = await User.findById(source.student).session(session).lean();
    });
    if (student) await notifyUser(student, resultStatus === 'Refunded' ? 'Extra-hours charge refunded' : 'Deferred extra-hours charge cancelled', resultStatus === 'Refunded' ? `EGP ${reversedAmount.toFixed(2)} was returned to your wallet.` : 'The deferred extra-hours charge was removed from your next installment.');
    return { status: 200, resultStatus };
  } catch (error) {
    return { status: error.status || 500, error: error.status ? error.message : 'Unable to reverse the extra-hours charge' };
  } finally { await session.endSession(); }
};

exports.getExtraHoursFinancialRecord = async (req, res) => {
  try {
    if (!require('mongoose').isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'Invalid financial record ID' });
    const request = await StudentActionRequest.findOne({ _id: req.params.requestId, type: 'extraHours' }).populate('student', 'fullName studentId email').populate('extraHours.courses.course', 'code name').lean();
    if (!request) return res.status(404).json({ message: 'Financial record not found' });
    return res.json({ record: { ...request, reference: request.extraHours?.transactionReference || request.extraHours?.deferredChargeReference || null } });
  } catch { return res.status(500).json({ message: 'Unable to load financial record details' }); }
};
