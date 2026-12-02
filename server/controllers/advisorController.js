const User = require('../models/User');
const { notifyUser } = require('../services/notifications');
const mongoose = require('mongoose');
const AdvisorAssignment = require('../models/AdvisorAssignment');
const AdvisorRosterEvent = require('../models/AdvisorRosterEvent');
const StudentSchedule = require('../models/StudentSchedule');
const { sendAdvisorAddedEmail, sendAdvisorRemovedEmail } = require('../services/mailer');

const normalizeEmail = (value) => String(value ?? '').trim().toLowerCase();
const isStaffEmail = (email) => /^[^\s@]+@(?:student\.)?guc\.edu\.eg$/i.test(email);
// Existing advisor documents have no inAdvisingSystem field; treat missing as "in the system".
const inSystem = (advisor) => advisor.inAdvisingSystem !== false;
const actor = (user) => ({ performedByEmail: user.email, performedByName: user.fullName });
const advisorView = (advisor, extra = {}) => ({
  id: advisor._id, fullName: advisor.fullName, email: advisor.email,
  inAdvisingSystem: inSystem(advisor), accountStatus: advisor.isActive ? 'Active' : 'Inactive', ...extra
});

// Validates the email and returns { advisor } or { status, message }.
const findAdvisorByEmail = async (rawEmail) => {
  const email = normalizeEmail(rawEmail);
  if (!isStaffEmail(email)) return { status: 400, message: 'Enter a valid advisor GUC email ending in @guc.edu.eg' };
  const advisor = await User.findOne({ email, role: 'advisor' });
  if (!advisor) return { status: 404, message: 'No advisor account exists with this GUC email' };
  return { advisor };
};

const studentCounts = async (emails) => {
  const rows = await User.aggregate([
    { $match: { role: 'advisingStudent', assignedAdvisorEmail: { $in: emails } } },
    { $group: { _id: '$assignedAdvisorEmail', count: { $sum: 1 } } }
  ]);
  return new Map(rows.map((row) => [row._id, row.count]));
};

// Valid email -> the advisor's full name is displayed (Req 11 comment; used before add/remove).
exports.lookupAdvisor = async (req, res) => {
  try {
    const found = await findAdvisorByEmail(req.query.email);
    if (!found.advisor) return res.status(found.status).json({ message: found.message });
    const counts = await studentCounts([found.advisor.email]);
    res.json({ advisor: advisorView(found.advisor, { assignedStudentCount: counts.get(found.advisor.email) || 0 }) });
  } catch {
    res.status(500).json({ message: 'Unable to look up the advisor' });
  }
};

exports.listAdvisors = async (_req, res) => {
  try {
    const advisors = await User.find({ role: 'advisor' }).sort({ fullName: 1 });
    const counts = await studentCounts(advisors.map((advisor) => advisor.email));
    res.json({ count: advisors.length, advisors: advisors.map((advisor) => advisorView(advisor, { assignedStudentCount: counts.get(advisor.email) || 0 })) });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve advisors' });
  }
};

// Req 11 (minimal, so that the "added" email of Req 13 can be triggered).
exports.addAdvisor = async (req, res) => {
  try {
    const found = await findAdvisorByEmail(req.body.email);
    if (!found.advisor) return res.status(found.status).json({ message: found.message });
    if (!found.advisor.isActive) return res.status(409).json({ message: 'This advisor account is deactivated' });

    // Conditional update so two simultaneous requests cannot both succeed (or both send mail).
    const advisor = await User.findOneAndUpdate(
      { _id: found.advisor._id, role: 'advisor', inAdvisingSystem: false },
      { $set: { inAdvisingSystem: true, advisingSystemChangedAt: new Date() } },
      { returnDocument: 'after' }
    );
    if (!advisor) return res.status(409).json({ message: `${found.advisor.fullName} is already in the advising system` });

    const emailStatus = await sendAdvisorAddedEmail(advisor, req.user);
    await AdvisorRosterEvent.create({ advisor: advisor._id, advisorEmail: advisor.email, advisorName: advisor.fullName, action: 'added', emailStatus, ...actor(req.user) });
    res.status(200).json({ message: `${advisor.fullName} was added to the advising system`, emailStatus, advisor: advisorView(advisor, { assignedStudentCount: 0 }) });
  } catch {
    res.status(500).json({ message: 'Unable to add the advisor' });
  }
};

// Req 12: remove an advisor from the advising system by GUC email.
// The advisor account, the AdvisorAssignment history and any schedule activity history
// are left untouched; only the advisor's roster flag and their current student links change.
exports.removeAdvisor = async (req, res) => {
  try {
    const found = await findAdvisorByEmail(req.params.email);
    if (!found.advisor) return res.status(found.status).json({ message: found.message });

    const advisor = await User.findOneAndUpdate(
      { _id: found.advisor._id, role: 'advisor', inAdvisingSystem: { $ne: false } },
      { $set: { inAdvisingSystem: false, advisingSystemChangedAt: new Date() } },
      { returnDocument: 'after' }
    );
    if (!advisor) return res.status(409).json({ message: `${found.advisor.fullName} is already removed from the advising system` });

    // Students keep everything except the advisor link, which the Coordinator must reassign.
    const students = await User.find({ role: 'advisingStudent', assignedAdvisorEmail: advisor.email }).select('studentId');
    if (students.length) {
      await AdvisorAssignment.insertMany(students.map((student) => ({
        student: student._id, studentId: student.studentId, action: 'unassigned',
        previousAdvisorEmail: advisor.email, previousAdvisorName: advisor.fullName,
        reason: 'Advisor removed from the advising system', ...actor(req.user)
      })));
      await User.updateMany({ _id: { $in: students.map((student) => student._id) } }, { $unset: { assignedAdvisorEmail: '' } });
    }

    const emailStatus = await sendAdvisorRemovedEmail(advisor, req.user);
    await AdvisorRosterEvent.create({
      advisor: advisor._id, advisorEmail: advisor.email, advisorName: advisor.fullName, action: 'removed',
      unassignedStudentCount: students.length, emailStatus, ...actor(req.user)
    });
    res.status(200).json({
      message: `${advisor.fullName} was removed from the advising system`,
      unassignedStudentCount: students.length,
      unassignedStudentIds: students.map((student) => student.studentId),
      emailStatus,
      advisor: advisorView(advisor, { assignedStudentCount: 0 })
    });
  } catch {
    res.status(500).json({ message: 'Unable to remove the advisor' });
  }
};

// Req 14: assign or reassign an advisor to an advising student.
// Only assignedAdvisorEmail changes, so the schedule, requests and plans are preserved;
// the change is appended to the AdvisorAssignment history.
exports.assignAdvisor = async (req, res) => {
  try {
    const studentId = String(req.params.studentId ?? '').trim();
    if (!studentId) return res.status(400).json({ message: 'A student ID is required' });

    const advisorEmail = typeof req.body?.advisorEmail === 'string' ? normalizeEmail(req.body.advisorEmail) : '';
    if (!advisorEmail) return res.status(400).json({ message: 'A valid advisorEmail is required' });

    const student = await User.findOne({ studentId });
    if (!student || !['normalStudent', 'advisingStudent'].includes(student.role)) {
      return res.status(404).json({ message: 'No student exists with this student ID' });
    }
    if (student.role !== 'advisingStudent') {
      return res.status(400).json({ message: 'Advisors can only be assigned to advising students' });
    }

    const found = await findAdvisorByEmail(advisorEmail);
    if (!found.advisor) return res.status(found.status).json({ message: found.message });
    const advisor = found.advisor;
    if (!advisor.isActive) return res.status(409).json({ message: 'This advisor account is deactivated' });
    if (!inSystem(advisor)) return res.status(409).json({ message: 'This advisor has been removed from the advising system' });

    const previousStoredEmail = student.assignedAdvisorEmail || null;
    const previousEmail = normalizeEmail(previousStoredEmail) || null;
    if (previousEmail === advisor.email) {
      return res.status(409).json({ message: `${advisor.fullName} is already assigned to this student` });
    }
    const previous = previousEmail ? await User.findOne({ email: previousEmail }).select('fullName email') : null;

    // Guard against a concurrent change: only update if the advisor is still the one we read.
    const updated = await User.findOneAndUpdate(
      { _id: student._id, assignedAdvisorEmail: previousStoredEmail },
      { $set: { assignedAdvisorEmail: advisor.email } },
      { returnDocument: 'after' }
    );
    if (!updated) return res.status(409).json({ message: "The student's advisor changed while you were working. Refresh and try again." });

    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
    try {
      await AdvisorAssignment.create({
        student: student._id, studentId: student.studentId,
        action: previousEmail ? 'reassigned' : 'assigned',
        advisorEmail: advisor.email, advisorName: advisor.fullName,
        ...(previousEmail ? { previousAdvisorEmail: previousEmail, previousAdvisorName: previous?.fullName } : {}),
        ...(reason ? { reason } : {}), ...actor(req.user)
      });
    } catch (error) {
      const rollbackUpdate = previousStoredEmail
        ? { $set: { assignedAdvisorEmail: previousStoredEmail } }
        : { $unset: { assignedAdvisorEmail: '' } };
      try {
        const rolledBack = await User.findOneAndUpdate(
          { _id: student._id, assignedAdvisorEmail: advisor.email },
          rollbackUpdate,
          { returnDocument: 'after' }
        );
        if (!rolledBack) console.error('Unable to roll back advisor assignment after history write failed');
      } catch (rollbackError) {
        console.error('Unable to roll back advisor assignment:', rollbackError.message);
      }
      throw error;
    }

    await notifyUser(advisor, 'Advising student assigned', `${student.fullName} (${student.studentId}) has been assigned to you.`);

    res.status(200).json({
      message: previousEmail ? `Student reassigned to ${advisor.fullName}` : `${advisor.fullName} assigned to the student`,
      student: {
        id: student._id,
        studentId: student.studentId,
        fullName: student.fullName,
        assignedAdvisor: { fullName: advisor.fullName, email: updated.assignedAdvisorEmail || advisor.email }
      }
    });
  } catch (error) {
    console.error('Unable to assign advisor:', error.message);
    res.status(500).json({ message: 'Unable to assign the advisor' });
  }
};

exports.advisorHistory = async (req, res) => {
  try {
    const student = await User.findOne({ studentId: req.params.studentId?.trim(), role: 'advisingStudent' }).select('studentId fullName');
    if (!student) return res.status(404).json({ message: 'No advising student exists with this student ID' });
    const history = await AdvisorAssignment.find({ student: student._id }).sort({ createdAt: -1 }).lean();
    res.json({ studentId: student.studentId, fullName: student.fullName, count: history.length, history });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve the advisor history' });
  }
};

// Advisor directory for requirements 50 and 51. Search is limited to advising students.
exports.listAdvisingStudents = async (req, res) => {
  try {
    const { advisor, major, advisingReason, scheduleStatus, pendingRequestType, search } = req.query;
    const query = { role: 'advisingStudent' };
    const searchTerm = String(search || '').trim();
    if (searchTerm) {
      const escapedSearch = escapeRegex(searchTerm);
      const studentIdPattern = searchTerm.replace(/[-\s]/g, '').split('').map(escapeRegex).join('[-\\s]*');
      query.$or = [
        { studentId: new RegExp(`^${studentIdPattern}$`, 'i') },
        { fullName: new RegExp(escapedSearch, 'i') },
        { email: new RegExp(escapedSearch, 'i') }
      ];
    }
    if (major) {
      if (!['CS', 'DMET'].includes(String(major).toUpperCase())) return res.status(400).json({ message: 'major must be CS or DMET' });
      query.major = String(major).toUpperCase();
    }
    if (advisingReason) query.advisingReason = new RegExp(escapeRegex(advisingReason), 'i');
    if (advisor) {
      if (['me', 'self'].includes(String(advisor).toLowerCase())) query.assignedAdvisorEmail = req.user.email;
      else {
        const advisorRegex = new RegExp(escapeRegex(advisor), 'i');
        const matchingAdvisors = await User.find({ role: 'advisor', $or: [{ email: advisorRegex }, { fullName: advisorRegex }] }).select('email').lean();
        query.assignedAdvisorEmail = { $in: matchingAdvisors.map((item) => item.email) };
      }
    }
    const students = await User.find(query).select('fullName studentId email major currentSemester assignedAdvisorEmail advisingReason scheduleStatus pendingRequestType workflowStatus blockingStep updatedAt').sort({ studentId: 1 }).lean();
    const emails = [...new Set(students.map((student) => student.assignedAdvisorEmail).filter(Boolean))];
    const advisors = await User.find({ email: { $in: emails } }).select('fullName email').lean();
    const byEmail = new Map(advisors.map((advisor) => [advisor.email, advisor]));
    const schedules = await StudentSchedule.find({ student: { $in: students.map((student) => student._id) } }).sort({ updatedAt: -1 }).select('student status pendingRequestType updatedAt').lean();
    const latestByStudent = new Map();
    schedules.forEach((schedule) => { if (!latestByStudent.has(String(schedule.student))) latestByStudent.set(String(schedule.student), schedule); });
    const filtered = students.map((student) => {
      const latest = latestByStudent.get(String(student._id));
      return {
        ...student,
        assignedAdvisor: byEmail.get(student.assignedAdvisorEmail)
          ? { fullName: byEmail.get(student.assignedAdvisorEmail).fullName, email: student.assignedAdvisorEmail }
          : null,
        advisingReason: student.advisingReason || null,
        workflowStatus: student.workflowStatus || latest?.status || student.scheduleStatus || null,
        scheduleStatus: latest?.status || student.scheduleStatus || student.workflowStatus || null,
        blockingStep: student.blockingStep || null,
        lastUpdatedAt: latest?.updatedAt || student.updatedAt || null,
        pendingRequestType: student.pendingRequestType || latest?.pendingRequestType || null
      };
    }).filter((student) => {
      const matchesSchedule = !scheduleStatus || student.scheduleStatus?.toLowerCase() === String(scheduleStatus).toLowerCase();
      const matchesRequest = !pendingRequestType || student.pendingRequestType?.toLowerCase().includes(String(pendingRequestType).toLowerCase());
      return matchesSchedule && matchesRequest;
    });
    res.json({
      count: filtered.length,
      students: filtered.map((student) => ({
        id: student._id,
        studentId: student.studentId,
        fullName: student.fullName,
        email: student.email,
        major: student.major,
        currentSemester: student.currentSemester,
        advisingReason: student.advisingReason,
        workflowStatus: student.workflowStatus,
        scheduleStatus: student.scheduleStatus,
        blockingStep: student.blockingStep,
        lastUpdatedAt: student.lastUpdatedAt,
        pendingRequestType: student.pendingRequestType,
        assignedAdvisor: student.assignedAdvisor
      }))
    });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve advising students' });
  }
};

// Req 53: open one advising student's details from the advisor list.
exports.getAdvisingStudent = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Advising student not found' });
  try {
    const student = await User.findOne({ _id: req.params.id, role: 'advisingStudent' })
      .select('fullName email studentId studentType faculty major currentSemester studyGroup academicStanding assignedAdvisorEmail workflowStatus blockingStep updatedAt')
      .lean();
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    const advisor = student.assignedAdvisorEmail
      ? await User.findOne({ email: student.assignedAdvisorEmail, role: 'advisor' }).select('fullName email').lean()
      : null;
    res.json({ student: {
      id: student._id, fullName: student.fullName, email: student.email, studentId: student.studentId,
      studentType: student.studentType, faculty: student.faculty || 'MET', major: student.major,
      currentSemester: student.currentSemester, studyGroup: student.studyGroup,
      academicStanding: student.academicStanding,
      assignedAdvisor: advisor ? { fullName: advisor.fullName, email: advisor.email } : null,
      workflowStatus: student.workflowStatus, blockingStep: student.blockingStep || null,
      lastUpdateTime: student.updatedAt,
      updatedAt: student.updatedAt
    } });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve advising student details' });
  }
};

function escapeRegex(value) { return String(value).replace(/[.*+^${}()|[\]\\]/g, '\\$&'); }
