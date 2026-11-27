const StudentSchedule = require('../models/StudentSchedule');
const WholeScheduleSwapRequest = require('../models/WholeScheduleSwapRequest');
const CourseOffering = require('../models/CourseOffering');

const slotDetails = (slot) => slot ? { type: slot.type, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room } : null;

exports.listMySchedulingRequests = async (req, res) => {
  try {
    const { type, status } = req.query;
    if (type && !['wholeScheduleSwap', 'slotChange'].includes(type)) return res.status(400).json({ message: 'Invalid request type' });
    let requests = [];
    if ((!type || type === 'wholeScheduleSwap') && req.user.role === 'normalStudent') {
      const now = new Date();
      await WholeScheduleSwapRequest.updateMany({ requester: req.user._id, status: 'Open', expiresAt: { $lte: now } }, { $set: { status: 'Expired' } });
      const swaps = await WholeScheduleSwapRequest.find({ requester: req.user._id }).populate('term', 'name academicYear season').populate('completedBy', 'fullName').populate('currentSchedule.course', 'code name').populate('currentSchedule.offering', 'slots').sort({ createdAt: -1 }).lean();
      requests.push(...swaps.map((item) => ({
        id: String(item._id), type: 'wholeScheduleSwap', typeLabel: 'Whole-Schedule Swap', submittedAt: item.createdAt,
        status: item.status, term: item.term?.name || '',
        response: item.status === 'Completed' ? { note: 'The whole-schedule swap was completed.', by: item.completedBy?.fullName || '', at: item.completedAt || null } : null,
        canWithdraw: item.status === 'Open' && item.expiresAt > now,
        details: { currentGroup: item.currentGroup, desiredGroups: item.desiredGroups, completedGroup: item.completedGroup || null, expiresAt: item.expiresAt,
          currentSchedule: (item.currentSchedule || []).map((entry) => {
            const slot = entry.offering?.slots?.find((candidate) => String(candidate._id) === String(entry.slot));
            return { courseCode: entry.course?.code || '', courseName: entry.course?.name || '', slot: slotDetails(slot) };
          }) }
      })));
    }
    if ((!type || type === 'slotChange') && req.user.role === 'advisingStudent') {
      const schedules = await StudentSchedule.find({ student: req.user._id, scheduleType: 'advising', 'slotChangeRequests.0': { $exists: true } }).populate('term', 'name').lean();
      const offeringIds = [...new Set(schedules.flatMap((schedule) => (schedule.slotChangeRequests || []).flatMap((item) => [item.offering, item.replacementOffering].filter(Boolean).map(String))))];
      const offerings = await CourseOffering.find({ _id: { $in: offeringIds } }).populate('course', 'code name').lean();
      const offeringById = new Map(offerings.map((item) => [String(item._id), item]));
      for (const schedule of schedules) for (const item of schedule.slotChangeRequests || []) {
        const offering = offeringById.get(String(item.offering));
        const replacement = offeringById.get(String(item.replacementOffering));
        const currentSlot = offering?.slots?.find((slot) => String(slot._id) === String(item.slot));
        const replacementSlot = replacement?.slots?.find((slot) => String(slot._id) === String(item.replacementSlot));
        requests.push({
          id: String(item._id), type: 'slotChange', typeLabel: 'Slot Change', submittedAt: item.requestedAt || item.createdAt,
          status: item.status, term: schedule.term?.name || '',
          response: item.respondedAt ? { note: item.responseNote || '', by: item.respondedBy?.name || '', role: item.respondedBy?.role || '', at: item.respondedAt, replacementSlot: item.status === 'approved' ? slotDetails(replacementSlot) : null } : null,
          canWithdraw: item.status === 'pending',
          details: { courseCode: offering?.course?.code || '', courseName: offering?.course?.name || '', componentType: item.componentType, currentSlot: slotDetails(currentSlot), preferenceNote: item.preferenceNote || '' }
        });
      }
    }
    const statuses = { Pending: ['pending', 'Open'], Accepted: ['approved', 'Completed'], Approved: ['approved'], Completed: ['Completed'], Rejected: ['rejected'], Withdrawn: ['withdrawn', 'Withdrawn'], Expired: ['Expired'] };
    if (status) {
      if (!statuses[status]) return res.status(400).json({ message: 'Invalid status filter' });
      requests = requests.filter((item) => statuses[status].includes(item.status));
    }
    requests.sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0));
    res.json({ count: requests.length, requests });
  } catch (error) {
    console.error('Unable to list own scheduling requests:', error.message);
    res.status(500).json({ message: 'Unable to load your scheduling requests' });
  }
};
