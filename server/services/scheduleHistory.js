const ScheduleHistory = require('../models/ScheduleHistory');

exports.recordScheduleAction = async ({ student, schedule, action, staff, reopeningReason }) => {
  const reason = String(reopeningReason || '').trim();
  return ScheduleHistory.create({
  student: student._id,
  studentId: student.studentId || String(student._id),
  action,
  scheduleVersion: schedule.version || 1,
  staffName: staff.fullName,
  staffEmail: staff.email,
  staffRole: staff.role,
  ...(action === 'reopened' ? { reopeningReason: reason || 'Schedule edit submitted' } : {}),
  occurredAt: new Date()
  });
};
