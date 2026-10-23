const User = require('../models/User');
const StudentSchedule = require('../models/StudentSchedule');
const WholeScheduleSwapRequest = require('../models/WholeScheduleSwapRequest');
const StudentActionRequest = require('../models/StudentActionRequest');

exports.getWorkflowDashboard = async (_req, res) => {
  try {
    const [students, schedules, swaps, requests] = await Promise.all([
      User.find({ role: { $in: ['normalStudent', 'advisingStudent'] } })
        .select('fullName email studentId role studentType assignedAdvisorEmail workflowStatus blockingStep pendingRequestType scheduleStatus').sort({ studentId: 1 }).lean(),
      StudentSchedule.find({}).sort({ updatedAt: -1 })
        .select('student term scheduleType status blockingIssues pendingRequestType slotChangeRequests additionalCourseIds additionalCoursesApprovalStatus updatedAt').populate('term', 'name').lean(),
      WholeScheduleSwapRequest.find({ status: { $in: ['Open', 'Completed'] } })
        .populate('requester', 'fullName studentId studyGroup').populate('completedBy', 'fullName studentId').populate('term', 'name').sort({ updatedAt: -1 }).lean(),
      StudentActionRequest.find({}).populate('student', 'fullName studentId studentType assignedAdvisorEmail').sort({ updatedAt: -1 }).lean()
    ]);
    const latestSchedule = new Map();
    schedules.forEach((schedule) => {
      const id = String(schedule.student);
      if (!latestSchedule.has(id)) latestSchedule.set(id, schedule);
    });
    const requestsByStudent = new Map();
    requests.forEach((request) => {
      const id = String(request.student?._id || request.student);
      if (!requestsByStudent.has(id)) requestsByStudent.set(id, []);
      requestsByStudent.get(id).push(request);
    });
    const workflows = students.map((student) => {
      const schedule = latestSchedule.get(String(student._id)) || null;
      const studentRequests = requestsByStudent.get(String(student._id)) || [];
      const studentSwaps = swaps.filter((swap) => String(swap.requester?._id) === String(student._id));
      const pendingRequests = studentRequests.filter((request) => request.status === 'requiresAction');
      const pendingSlotChanges = schedule?.slotChangeRequests?.filter((request) => request.status === 'pending') || [];
      const states = [];
      if (schedule?.status) states.push(schedule.status);
      else if (student.workflowStatus) states.push(student.workflowStatus);
      if (pendingSlotChanges.length) states.push('slot-change-pending');
      if (pendingRequests.some((request) => request.type === 'exitExam')) states.push('exit-exam-pending');
      if (studentSwaps.some((swap) => swap.status === 'Open')) states.push('swap-open');
      if (studentSwaps.some((swap) => swap.status === 'Completed')) states.push('swap-completed');

      let blockingStep = student.blockingStep || null;
      if (!blockingStep && schedule?.blockingIssues?.length) blockingStep = 'schedule-validation';
      if (!blockingStep && schedule?.additionalCoursesApprovalStatus === 'pending') blockingStep = 'approval-and-payment';
      if (!blockingStep && schedule?.additionalCourseIds?.length && schedule.additionalCoursesApprovalStatus !== 'approved') blockingStep = 'approval-and-payment';
      if (!blockingStep && pendingSlotChanges.length) blockingStep = 'slot-change-review';
      if (!blockingStep && pendingRequests.length) blockingStep = `${pendingRequests[0].type}-response`;
      if (!blockingStep && schedule?.status === 'draft') blockingStep = 'schedule-draft';
      const type = student.studentType || (student.role === 'normalStudent' ? 'normal' : 'advising');
      return {
        student: { id: student._id, fullName: student.fullName, email: student.email, studentId: student.studentId, role: student.role, studentType: type, assignedAdvisorEmail: student.assignedAdvisorEmail || null },
        schedule,
        workflowStatus: schedule?.status || student.workflowStatus || student.scheduleStatus || 'not-started',
        blockingStep,
        states,
        requests: studentRequests,
        awaitingAction: [
          ...pendingRequests.map((request) => ({ id: request._id, type: request.type, status: request.status })),
          ...pendingSlotChanges.map((request) => ({ id: request._id, type: 'slotChange', status: request.status, scheduleId: schedule._id, preferenceNote: request.preferenceNote }))
        ],
        pendingSlotChangeCount: pendingSlotChanges.length,
        swaps: studentSwaps.map((swap) => ({ id: swap._id, status: swap.status, term: swap.term?.name || null }))
      };
    });
    const byStudentType = {};
    const byAdvisor = {};
    workflows.forEach((item) => {
      byStudentType[item.student.studentType] = (byStudentType[item.student.studentType] || 0) + 1;
      const advisor = item.student.assignedAdvisorEmail || 'Unassigned';
      byAdvisor[advisor] = (byAdvisor[advisor] || 0) + 1;
    });
    const byRequestType = {};
    requests.forEach((request) => {
      const type = request.type || 'unknown';
      byRequestType[type] ||= { total: 0, awaitingAction: 0 };
      byRequestType[type].total += 1;
      if (request.status === 'requiresAction') byRequestType[type].awaitingAction += 1;
    });
    if (swaps.length) byRequestType.wholeScheduleSwap = { total: swaps.length, awaitingAction: swaps.filter((swap) => swap.status === 'Open').length };
    res.json({
      normalStudentSwaps: swaps.map((swap) => ({ ...swap, requestStatus: swap.status })),
      workflows,
      grouped: { byStudentType, byAdvisor, byRequestType }
    });
  } catch (error) {
    console.error('Unable to build workflow dashboard:', error.message);
    res.status(500).json({ message: 'Unable to retrieve workflow dashboard' });
  }
};
