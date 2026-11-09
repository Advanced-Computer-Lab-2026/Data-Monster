const StudentActionRequest = require('../models/StudentActionRequest');

// Req 98–100: coordinator financial ledger, searched and filtered before returning records.
exports.listExtraHoursFinancialRecords = async (req, res) => {
  const { search = '', from = '', to = '', settlementOption = '', status = '' } = req.query;
  const page = Number.parseInt(req.query.page, 10) || 1;
  const pageSize = Number.parseInt(req.query.pageSize, 10) || 25;
  if (page < 1 || pageSize < 1 || pageSize > 100) return res.status(400).json({ message: 'Page must be positive and page size must be between 1 and 100' });
  const allowedOptions = ['wallet', 'gateway', 'deferred'];
  const allowedStatuses = ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded', 'Not settled'];
  if (settlementOption && !allowedOptions.includes(settlementOption)) return res.status(400).json({ message: 'Invalid settlement option' });
  if (status && !allowedStatuses.includes(status)) return res.status(400).json({ message: 'Invalid settlement status' });
  const date = (value, end = false) => {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}Z`);
    return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? false : parsed;
  };
  const start = date(from); const finish = date(to, true);
  if (start === false || finish === false || (start && finish && start > finish)) return res.status(400).json({ message: 'Provide a valid date range' });
  try {
    const docs = await StudentActionRequest.find({ type: 'extraHours' }).populate('student', 'fullName studentId').sort({ 'extraHours.confirmationDate': -1, createdAt: -1 }).lean();
    const q = String(search).trim().toLowerCase();
    const filtered = docs.filter((request) => {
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
    const offset = (page - 1) * pageSize;
    res.json({ count: filtered.length, page, pageSize, totalPages: Math.ceil(filtered.length / pageSize), records: filtered.slice(offset, offset + pageSize) });
  } catch { res.status(500).json({ message: 'Unable to load extra-hours financial records' }); }
};

exports.getExtraHoursFinancialRecord = async (req, res) => {
  try {
    if (!require('mongoose').isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'Invalid financial record ID' });
    const request = await StudentActionRequest.findOne({ _id: req.params.requestId, type: 'extraHours' }).populate('student', 'fullName studentId email').populate('extraHours.courses.course', 'code name').lean();
    if (!request) return res.status(404).json({ message: 'Financial record not found' });
    return res.json({ record: { ...request, reference: request.extraHours?.transactionReference || request.extraHours?.deferredChargeReference || null } });
  } catch { return res.status(500).json({ message: 'Unable to load financial record details' }); }
};
