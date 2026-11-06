const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const AcademicTerm = require('../models/AcademicTerm');
const StudentActionRequest = require('../models/StudentActionRequest');
const GraduationPlan = require('../models/GraduationPlan');
const { gradeIsFailed, studentHourAllowance } = require('../utils/advisingRules');
const { notifyCoordinators } = require('../services/notifications');

// Maximum total hours any student may ever be approved for (Requirement 83).
const MAXIMUM_APPROVED_HOURS = 34;

const latestTranscript = (student) => {
  const latest = new Map();
  (student.transcript || []).forEach((row) => latest.set(String(row.courseCode).toUpperCase(), row));
  return latest;
};
const completedCodesFor = (student) => new Set([...latestTranscript(student)]
  .filter(([, row]) => row.status === 'completed' && !gradeIsFailed(row.grade))
  .map(([code]) => code));
const resolveStudent = (id) => User.findOne({ ...(mongoose.isValidObjectId(id) ? { _id: id } : { studentId: id }), role: 'advisingStudent' });
const canAccess = (req, student) => req.user.role === 'advisor' && student.assignedAdvisorEmail === req.user.email;

async function contextFor(student) {
  const [requirements, terms, approvedExams, approvedHours, saved] = await Promise.all([
    CurriculumRequirement.find({ major: { $in: [student.major, 'ALL'] }, kind: 'course', courseCode: { $exists: true, $ne: '' }, appliesTo: { $in: ['all', 'advisingStudent'] } }).lean(),
    AcademicTerm.find({ termStart: { $gte: new Date() } }).sort({ termStart: 1 }).lean(),
    StudentActionRequest.find({ student: student._id, type: 'exitExam', status: 'approved' }).sort({ decidedAt: -1, updatedAt: -1 }).lean(),
    StudentActionRequest.find({ student: student._id, type: 'extraHours', status: 'approved' }).sort({ decidedAt: -1, updatedAt: -1 }).lean(),
    GraduationPlan.findOne({ student: student._id }).populate('assignments.course', 'code name creditHours offeringSeasons prerequisiteCodes').populate('assignments.term', 'name academicYear season termStart').lean()
  ]);
  const requiredCodes = [...new Set(requirements.map((item) => String(item.courseCode).toUpperCase()))];
  // Look courses up by curriculum code: a course shared by CS and DMET is stored with a combined major value.
  const courses = await Course.find({ code: { $in: requiredCodes } }).lean();
  const courseByCode = new Map(courses.map((course) => [course.code, course]));
  // Published/created offerings are used only when the catalogue records no offering season for a course.
  const offerings = await CourseOffering.find({ course: { $in: courses.map((course) => course._id) } }).populate('term', 'season').lean();
  const offeredSeasons = new Map();
  for (const offering of offerings) {
    if (!offering.term?.season) continue;
    const key = String(offering.course);
    offeredSeasons.set(key, new Set([...(offeredSeasons.get(key) || []), offering.term.season]));
  }
  const seasonsFor = (course) => (course.offeringSeasons?.length ? [...course.offeringSeasons] : [...(offeredSeasons.get(String(course._id)) || [])]);

  const passed = completedCodesFor(student);
  const transcriptLatest = latestTranscript(student);
  const failed = new Set([...transcriptLatest].filter(([, row]) => row.status === 'completed' && gradeIsFailed(row.grade)).map(([code]) => code));
  const current = new Set([...transcriptLatest].filter(([, row]) => row.status === 'current').map(([code]) => code));
  const failedRequiredCodes = [...failed].filter((code) => requiredCodes.includes(code) && !current.has(code));
  // An approved exit exam only applies when it covers the student's single remaining failed course.
  const exitExam = failedRequiredCodes.length === 1 ? approvedExams.find((request) => {
    const code = String(request.relatedId || '').trim().toUpperCase();
    return code && failed.has(code) && requiredCodes.includes(code);
  }) || null : null;
  const waivedCode = exitExam ? String(exitExam.relatedId).trim().toUpperCase() : null;
  // Courses placed before the student's current semester are treated as done unless the transcript shows them failed or unattended.
  // Planning covers the current and later semesters plus every failed or unattended required course.
  const semesterOf = new Map();
  for (const item of requirements) {
    const code = String(item.courseCode).toUpperCase();
    semesterOf.set(code, Math.min(semesterOf.get(code) ?? Infinity, Number(item.semester)));
  }
  const currentSemester = Number(student.currentSemester) || 1;
  const unattended = new Set([...transcriptLatest].filter(([, row]) => row.status === 'unattended').map(([code]) => code));
  const mustRetake = (code) => failed.has(code) || unattended.has(code);
  const assumedDone = new Set(requiredCodes.filter((code) => semesterOf.get(code) < currentSemester && !mustRetake(code)));
  const remaining = requiredCodes.filter((code) => !passed.has(code) && !current.has(code) && code !== waivedCode && (semesterOf.get(code) >= currentSemester || mustRetake(code))).map((code) => {
    const course = courseByCode.get(code);
    return course ? { _id: course._id, code: course.code, name: course.name, creditHours: course.creditHours, offeringSeasons: seasonsFor(course), prerequisiteCodes: course.prerequisiteCodes || [], failed: failed.has(code) } : { code, name: code, creditHours: requirements.find((r) => r.courseCode === code)?.creditHours || 0, offeringSeasons: [], prerequisiteCodes: [], unavailableInCatalogue: true };
  });

  // Extra-hours approvals are recorded as free-text requests. Only accept a clear numeric approved limit,
  // never above the 34-hour maximum, and never for probation students (Requirements 59 and 83).
  const standard = studentHourAllowance(student);
  const approvalAmounts = student.academicStanding === 'Probation' ? [] : approvedHours.map((request) => {
    const text = `${request.decisionNote || ''} ${request.details || ''}`;
    const total = text.match(/(?:limit|maximum|up to|total)\D{0,20}(\d+(?:\.\d+)?)\s*(?:credit\s*)?hours?/i);
    const extra = text.match(/(\d+(?:\.\d+)?)\s*(?:additional|extra)\s*(?:credit\s*)?hours?/i);
    const match = total || extra || text.match(/(?:approved\s*)?(\d+(?:\.\d+)?)\s*(?:credit\s*)?hours?/i);
    if (!match) return null;
    const amount = Number(match[1]);
    return (extra && match === extra) || (!total && amount < standard) ? standard + amount : amount;
  }).filter((value) => Number.isFinite(value) && value > 0);
  const allowedCreditHours = approvalAmounts.length ? Math.min(MAXIMUM_APPROVED_HOURS, Math.max(standard, ...approvalAmounts)) : standard;
  const failedCourses = remaining.filter((course) => course.failed);
  const exitExamPlacement = new Map();
  for (const course of failedCourses) {
    const courseCode = String(course.code).toUpperCase();
    const matchingTerms = terms.filter((term) => course.offeringSeasons.includes(term.season));
    const assignments = saved?.assignments || [];
    const alreadyAssigned = assignments.some((item) => String(item.course?.code || '').toUpperCase() === courseCode);
    const assignedAt = new Map(assignments.filter((item) => item.course && item.term).map((item) => [String(item.course.code).toUpperCase(), item.term.termStart]));
    const planCredits = new Map();
    assignments.forEach((item) => {
      if (item.course && item.term && String(item.course.code).toUpperCase() !== courseCode) {
        const key = String(item.term._id);
        planCredits.set(key, (planCredits.get(key) || 0) + Number(item.course.creditHours || 0));
      }
    });
    const prerequisitesCanFit = (term) => (course.prerequisiteCodes || []).every((rawCode) => {
      const code = String(rawCode).toUpperCase();
      if (passed.has(code) || current.has(code) || assumedDone.has(code)) return true;
      if (assignedAt.has(code)) return assignedAt.get(code) < term.termStart;
      if (saved) return false;
      const prerequisite = remaining.find((other) => String(other.code).toUpperCase() === code);
      return Boolean(prerequisite && terms.some((earlier) => earlier.termStart < term.termStart && prerequisite.offeringSeasons.includes(earlier.season)));
    });
    const validTerms = matchingTerms.filter((term) => prerequisitesCanFit(term) &&
      (alreadyAssigned || (planCredits.get(String(term._id)) || 0) + Number(course.creditHours || 0) <= allowedCreditHours));
    exitExamPlacement.set(courseCode, {
      courseNotOffered: matchingTerms.length === 0,
      noValidPlacement: matchingTerms.length > 0 && !alreadyAssigned && validTerms.length === 0,
      validTerms: validTerms.map((term) => ({ id: term._id, name: term.name, season: term.season }))
    });
  }
  return { remaining, terms, exitExam, waivedCode, allowedCreditHours, saved, passed, current, assumedDone, failedCourses, exitExamPlacement };
}

exports.getGraduationPlanOptions = async (req, res) => {
  try {
    const student = await resolveStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccess(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    const context = await contextFor(student);
    if (context.saved && String(context.saved.createdBy) !== String(req.user._id)) {
      return res.status(403).json({ message: 'A graduation-plan draft is private to the Advisor who created it' });
    }
    res.json({
      student: { id: student._id, studentId: student.studentId, fullName: student.fullName, major: student.major, currentSemester: student.currentSemester },
      remaining: context.remaining,
      failedCourses: context.failedCourses.map((course) => ({ ...course, exitExamReasons: context.exitExamPlacement.get(String(course.code).toUpperCase()) })),
      terms: context.terms,
      allowedCreditHours: context.allowedCreditHours,
      standardCreditHours: studentHourAllowance(student),
      approvedExitExam: context.exitExam ? { id: context.exitExam._id, courseCode: context.waivedCode, decisionNote: context.exitExam.decisionNote } : null,
      plan: context.saved ? { id: context.saved._id, status: context.saved.status || 'draft', submittedAt: context.saved.submittedAt || null, assignments: context.saved.assignments.map((item) => ({ courseId: item.course?._id, courseCode: item.course?.code, termId: item.term?._id, termName: item.term?.name, season: item.term?.season })), updatedAt: context.saved.updatedAt } : null
    });
  } catch { res.status(500).json({ message: 'Unable to load graduation plan options' }); }
};

exports.createExitExamRequest = async (req, res) => {
  const { courseCode: rawCourseCode, reasonType, reason } = req.body || {};
  const courseCode = String(rawCourseCode || '').trim().toUpperCase();
  const explanation = String(reason || '').trim();
  if (!courseCode || !['courseNotOffered', 'noValidPlacement'].includes(reasonType) || !explanation) {
    return res.status(400).json({ message: 'Select the failed course, choose a valid reason, and explain why it cannot be placed before graduation' });
  }
  if (explanation.length > 3000) return res.status(400).json({ message: 'The explanation must be 3000 characters or fewer' });
  try {
    const student = await resolveStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccess(req, student)) return res.status(403).json({ message: 'Advisors may request an exit exam only for their assigned advising students' });
    const context = await contextFor(student);
    if (context.failedCourses.length !== 1) return res.status(409).json({ message: `An exit exam request requires exactly one remaining failed course; this student has ${context.failedCourses.length}` });
    const course = context.failedCourses[0];
    if (String(course.code).toUpperCase() !== courseCode || !course._id) return res.status(400).json({ message: 'Select the student’s single remaining failed course' });
    const eligibility = context.exitExamPlacement.get(courseCode);
    if (!eligibility?.[reasonType]) {
      return res.status(409).json({ message: reasonType === 'courseNotOffered'
        ? `${courseCode} has an offering season matching an upcoming term`
        : `${courseCode} still has a valid placement in an upcoming term` });
    }
    const duplicate = await StudentActionRequest.exists({ student: student._id, type: 'exitExam', relatedId: courseCode, status: 'requiresAction' });
    if (duplicate) return res.status(409).json({ message: `An exit exam request for ${courseCode} is already pending` });
    const request = await StudentActionRequest.create({
      student: student._id,
      studentId: student.studentId,
      type: 'exitExam',
      details: explanation,
      relatedId: courseCode,
      requestedBy: { user: req.user._id, name: req.user.fullName, email: req.user.email, role: req.user.role },
      exitExam: { course: course._id, courseCode, reasonType }
    });
    await notifyCoordinators('Exit-exam request requires action', `${req.user.fullName} requested an exit exam for ${courseCode} for ${student.fullName} (${student.studentId}).`);
    res.status(201).json({ message: `Exit-exam request for ${courseCode} submitted`, request });
  } catch (error) {
    console.error('Unable to submit exit-exam request:', error.message);
    res.status(500).json({ message: 'Unable to submit exit-exam request' });
  }
};

async function validateAssignments(context, assignments, requireComplete) {
  const expected = new Map(context.remaining.filter((course) => course._id).map((course) => [String(course._id), course]));
  if (context.remaining.some((course) => course.unavailableInCatalogue)) {
    return { status: 409, body: { message: 'A remaining curriculum course is missing from the course catalogue', courses: context.remaining.filter((course) => course.unavailableInCatalogue).map((course) => course.code) } };
  }
  const submitted = new Set(assignments.map((item) => String(item.courseId)));
  const notRemaining = assignments.filter((item) => !expected.has(String(item.courseId))).map((item) => String(item.courseId));
  if (notRemaining.length) {
    const known = await Course.find({ _id: { $in: notRemaining.filter((id) => mongoose.isValidObjectId(id)) } }, 'code').lean();
    const labels = notRemaining.map((id) => known.find((course) => String(course._id) === id)?.code || id);
    return { status: 400, body: { message: `Only remaining courses can be assigned. Not a remaining course for this student: ${labels.join(', ')}`, notRemainingCourseCodes: labels } };
  }
  if (submitted.size !== assignments.length) return { status: 400, body: { message: 'Each remaining course can be assigned only once' } };
  if (requireComplete && (assignments.length !== expected.size || expected.size !== submitted.size)) {
    return { status: 400, body: { message: 'Assign every remaining course exactly once before submitting', missingCourseCodes: [...expected].filter(([id]) => !submitted.has(id)).map(([, course]) => course.code) } };
  }

  const termsById = new Map(context.terms.map((term) => [String(term._id), term]));
  const assignedAt = new Map();
  const totals = new Map();
  for (const item of assignments) {
    if (!item.courseId || !item.termId) return { status: 400, body: { message: 'Every assigned course needs a future term' } };
    const course = expected.get(String(item.courseId));
    const term = termsById.get(String(item.termId));
    if (!term) return { status: 400, body: { message: `Select a future Winter, Spring or Summer term for ${course.code}` } };
    if (!course.offeringSeasons.includes(term.season)) return { status: 400, body: { message: `${course.code} is not offered in ${term.season}` } };
    assignedAt.set(course.code, term.termStart);
    totals.set(String(term._id), (totals.get(String(term._id)) || 0) + Number(course.creditHours || 0));
  }
  const satisfied = (code) => context.passed.has(code) || context.current.has(code) || context.assumedDone.has(code) || code === context.waivedCode;
  for (const item of assignments) {
    const course = expected.get(String(item.courseId));
    for (const prerequisite of course.prerequisiteCodes) {
      if (satisfied(prerequisite)) continue;
      const prerequisiteTerm = assignedAt.get(prerequisite);
      const courseTerm = assignedAt.get(course.code);
      // An unfinished draft may still be missing a prerequisite assignment; submission requires the complete order.
      const prerequisiteId = [...expected].find(([, other]) => other.code === prerequisite)?.[0];
      if (!prerequisiteTerm && !requireComplete && prerequisiteId) continue;
      if (!prerequisiteTerm || prerequisiteTerm >= courseTerm) return { status: 400, body: { message: `${course.code} must be scheduled after prerequisite ${prerequisite} is completed or assigned to an earlier term` } };
    }
  }
  for (const [termId, credits] of totals) if (credits > context.allowedCreditHours) {
    return { status: 400, body: { message: `Term ${termsById.get(termId).name} contains ${credits} credit hours, above the ${context.allowedCreditHours}-hour allowance`, termId, assignedCreditHours: credits, allowedCreditHours: context.allowedCreditHours } };
  }
  return { assignments: assignments.map((item) => ({ course: item.courseId, term: item.termId })) };
}

async function getEditablePlan(req, res, student) {
  const plan = await GraduationPlan.findOne({ student: student._id });
  if (plan && (plan.status === 'submitted' || plan.submittedAt)) {
    res.status(409).json({ message: 'A submitted graduation plan is read-only while awaiting the Coordinator\'s decision' });
    return false;
  }
  if (plan && String(plan.createdBy) !== String(req.user._id)) {
    res.status(403).json({ message: 'A graduation-plan draft is private to the Advisor who created it' });
    return false;
  }
  return plan;
}

exports.saveGraduationPlan = async (req, res) => {
  try {
    const student = await resolveStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccess(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    const { assignments } = req.body || {};
    if (!Array.isArray(assignments) || assignments.some((item) => !item || typeof item !== 'object')) return res.status(400).json({ message: 'assignments must be a list of course and term IDs' });
    const existing = await getEditablePlan(req, res, student);
    if (existing === false) return;
    const context = await contextFor(student);
    const validation = await validateAssignments(context, assignments, false);
    if (validation.body) return res.status(validation.status).json(validation.body);
    const plan = await GraduationPlan.findOneAndUpdate({ student: student._id }, { $set: { updatedBy: req.user._id, assignments: validation.assignments, waivedCourseCodes: context.waivedCode ? [context.waivedCode] : [], approvedExitExam: context.exitExam?._id ?? null, allowedCreditHours: context.allowedCreditHours, status: 'draft', submittedAt: null }, $setOnInsert: { student: student._id, createdBy: req.user._id } }, { upsert: true, new: true, runValidators: true });
    res.json({ message: 'Graduation plan saved as a private draft', planId: plan._id, assignments: assignments.length, status: 'draft' });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') return res.status(400).json({ message: error.message });
    res.status(500).json({ message: 'Unable to save graduation plan' });
  }
};

exports.deleteGraduationPlan = async (req, res) => {
  try {
    const student = await resolveStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccess(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    const plan = await getEditablePlan(req, res, student);
    if (plan === false) return;
    if (!plan) return res.status(404).json({ message: 'Graduation-plan draft not found' });
    await plan.deleteOne();
    res.json({ message: 'Graduation-plan draft deleted' });
  } catch { res.status(500).json({ message: 'Unable to delete graduation-plan draft' }); }
};

exports.submitGraduationPlan = async (req, res) => {
  try {
    const student = await resolveStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccess(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    const plan = await getEditablePlan(req, res, student);
    if (plan === false) return;
    if (!plan) return res.status(404).json({ message: 'Save a graduation-plan draft before submitting it' });
    const context = await contextFor(student);
    const assignments = plan.assignments.map((item) => ({ courseId: item.course, termId: item.term }));
    const validation = await validateAssignments(context, assignments, true);
    if (validation.body) return res.status(validation.status).json(validation.body);
    plan.assignments = validation.assignments;
    plan.updatedBy = req.user._id;
    plan.waivedCourseCodes = context.waivedCode ? [context.waivedCode] : [];
    plan.approvedExitExam = context.exitExam?._id ?? null;
    plan.allowedCreditHours = context.allowedCreditHours;
    plan.status = 'submitted';
    plan.submittedAt = new Date();
    await plan.save();
    await notifyCoordinators('Graduation plan submitted for review', `${req.user.fullName} submitted a graduation plan for ${student.fullName} (${student.studentId}).`);
    res.json({ message: 'Graduation plan submitted and is read-only while awaiting the Coordinator\'s decision', planId: plan._id, status: plan.status });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') return res.status(400).json({ message: error.message });
    res.status(500).json({ message: 'Unable to submit graduation plan' });
  }
};
