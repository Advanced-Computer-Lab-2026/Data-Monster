// Populate the implemented application with repeatable, coherent evaluation fixtures.
// This only upserts records owned by this fixture set; it never clears collections.
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');
const Course = require('./models/Course');
const CurriculumRequirement = require('./models/CurriculumRequirement');
const AcademicTerm = require('./models/AcademicTerm');
const CourseOffering = require('./models/CourseOffering');
const StandardScheduleTemplate = require('./models/StandardScheduleTemplate');
const StudentSchedule = require('./models/StudentSchedule');
const SchedulingPreference = require('./models/SchedulingPreference');
const Notification = require('./models/Notification');
const WalletTransaction = require('./models/WalletTransaction');
const AdvisorAssignment = require('./models/AdvisorAssignment');
const AdvisorRosterEvent = require('./models/AdvisorRosterEvent');
const ScheduleHistory = require('./models/ScheduleHistory');
const WholeScheduleSwapRequest = require('./models/WholeScheduleSwapRequest');
const StudentActionRequest = require('./models/StudentActionRequest');
const GraduationPlan = require('./models/GraduationPlan');
const users = require('./data/users');
const { courses, requirements } = require('./data/curriculum');

dotenv.config();

const userSeedFilter = (user) => user.studentId
  ? { studentId: user.studentId }
  : { email: user.email };

const { timetablePositionMap, slotAt, seedRoomCode } = require('./utils/timetableLayout');
const termSpecs = [
  { name: 'Winter 2027', academicYear: '2026/2027', season: 'Winter', termStart: '2026-10-01', termEnd: '2027-02-28', teachingStart: '2026-10-15', teachingEnd: '2027-02-15', advisingDeadline: '2026-11-15', wholeScheduleSwapDeadline: '2027-02-01' },
  { name: 'Spring 2027', academicYear: '2026/2027', season: 'Spring', termStart: '2027-02-01', termEnd: '2027-06-30', teachingStart: '2027-03-01', teachingEnd: '2027-06-15', advisingDeadline: '2027-02-15', wholeScheduleSwapDeadline: '2027-05-30' },
  { name: 'Summer 2027', academicYear: '2026/2027', season: 'Summer', termStart: '2027-06-01', termEnd: '2027-08-31', teachingStart: '2027-07-01', teachingEnd: '2027-08-20', advisingDeadline: '2027-06-15', wholeScheduleSwapDeadline: '2027-08-10' },
  { name: 'Winter 2026', academicYear: '2025/2026', season: 'Winter', termStart: '2026-01-01', termEnd: '2026-03-01', teachingStart: '2026-01-10', teachingEnd: '2026-02-20', advisingDeadline: '2026-01-15', wholeScheduleSwapDeadline: '2026-02-10' }
];

const requirementTestCourses = [
  { code: 'TEST 999', name: 'Disposable Course CRUD Fixture', category: 'core', faculty: 'MET', major: 'CS', recommendedSemester: 10, offeringSeasons: ['Winter'], contactHours: { lecture: 2, tutorial: 0, lab: 0 }, creditHours: 1, prerequisiteCodes: [] },
  { code: 'TEST 998', name: 'Spring-Only Offering Validation Fixture', category: 'core', faculty: 'MET', major: 'CS', recommendedSemester: 10, offeringSeasons: ['Spring'], contactHours: { lecture: 2, tutorial: 0, lab: 0 }, creditHours: 1, prerequisiteCodes: [] },
  { code: 'TEST 997', name: 'Additional Course Credit Limit Fixture', category: 'core', faculty: 'MET', major: 'CS', recommendedSemester: 5, offeringSeasons: ['Spring'], contactHours: { lecture: 2, tutorial: 0, lab: 0 }, creditHours: 30, prerequisiteCodes: [] },
  { code: 'TEST 996', name: 'Additional One Credit Course Fixture', category: 'core', faculty: 'MET', major: 'CS', recommendedSemester: 5, offeringSeasons: ['Spring'], contactHours: { lecture: 2, tutorial: 0, lab: 0 }, creditHours: 1, prerequisiteCodes: [] },
  { code: 'TEST 995', name: 'Offering Copy Fixture', category: 'core', faculty: 'MET', major: 'CS', recommendedSemester: 5, offeringSeasons: ['Winter'], contactHours: { lecture: 2, tutorial: 0, lab: 0 }, creditHours: 1, prerequisiteCodes: [] },
  { code: 'TEST 994', name: 'Offering Create Fixture', category: 'core', faculty: 'MET', major: 'CS', recommendedSemester: 5, offeringSeasons: ['Spring'], contactHours: { lecture: 2, tutorial: 0, lab: 0 }, creditHours: 1, prerequisiteCodes: [] }
];
const requirementTestStudentIds = new Set(['61-2401', '61-2402', '61-2403', '61-2404']);

// Keep existing databases compatible with the normalized staff identities below.
// The seed is intentionally additive, so migrate legacy email values before upserting.
const legacyEmailMap = new Map([
  ['advisor@guc.edu.eg', 'salma.hassan@guc.edu.eg'],
  ['mark.ket@guc.edu.eg', 'mark.ket@student.guc.edu.eg'],
  ['mohamed.elsegeeny@guc.edu.eg', 'mohamed.elsegeeny@student.guc.edu.eg'],
  ['omar.fakhry@guc.edu.eg', 'omar.fakhry@student.guc.edu.eg']
]);
const replacedAccountEmails = new Set([
  'advisor@guc.edu.eg',
  'mark.ket@guc.edu.eg',
  'mohamed.elsegeeny@guc.edu.eg',
  'omar.fakhry@guc.edu.eg'
]);

async function migrateLegacyStaffIdentities() {
  // Reconcile the two historical Aly records before changing either email.
  // The unique email index means the old advising record must move out of the
  // normal-student email first, and a partially seeded normal record must not
  // be duplicated on a retry.
  const legacyAdvisingAly = await User.findOne({ studentId: '61-2412', email: 'aly.elamragy@student.guc.edu.eg' }).select('_id');
  if (legacyAdvisingAly) {
    const zeyad = await User.findOne({ email: 'zeyad.abdelhamid@student.guc.edu.eg', _id: { $ne: legacyAdvisingAly._id } }).select('_id');
    if (zeyad) await User.deleteOne({ _id: legacyAdvisingAly._id });
    else await User.updateOne({ _id: legacyAdvisingAly._id }, { $set: { fullName: 'Zeyad Abdelhamid', email: 'zeyad.abdelhamid@student.guc.edu.eg' } });
  }
  const legacyNormalAly = await User.findOne({ studentId: '61-2410', email: 'alyelamragy@gmail.com' }).select('_id');
  if (legacyNormalAly) {
    const currentNormalAly = await User.findOne({ email: 'aly.elamragy@student.guc.edu.eg', _id: { $ne: legacyNormalAly._id } }).select('_id studentId');
    if (currentNormalAly) await User.deleteOne({ _id: legacyNormalAly._id });
    else await User.updateOne({ _id: legacyNormalAly._id }, { $set: { email: 'aly.elamragy@student.guc.edu.eg' } });
  }
  for (const identity of [
    ['mark.ket@student.guc.edu.eg', '61-2407'],
    ['omar.fakhry@student.guc.edu.eg', '61-2408'],
    ['zeyad.abdelhamid@student.guc.edu.eg', '61-2412'],
    ['aly.elamragy@student.guc.edu.eg', '61-2410']
  ]) {
    await User.deleteMany({ email: identity[0], studentId: { $ne: identity[1] } });
  }
  for (const [legacyEmail, normalizedEmail] of legacyEmailMap) {
    const legacyUser = await User.findOne({ email: legacyEmail }).select('_id');
    if (legacyUser) {
      const normalizedUser = await User.findOne({ email: normalizedEmail, _id: { $ne: legacyUser._id } }).select('_id');
      if (normalizedUser || replacedAccountEmails.has(legacyEmail)) await User.deleteOne({ _id: legacyUser._id });
      else await User.updateOne({ _id: legacyUser._id }, { $set: { email: normalizedEmail } });
    }
    const advisorReferenceEmail = legacyEmail === 'mark.ket@guc.edu.eg' ? 'salma.hassan@guc.edu.eg' : normalizedEmail;
    await User.updateMany({ assignedAdvisorEmail: legacyEmail }, { $set: { assignedAdvisorEmail: advisorReferenceEmail } });
    await AdvisorAssignment.updateMany({ advisorEmail: legacyEmail }, { $set: { advisorEmail: advisorReferenceEmail } });
    await AdvisorAssignment.updateMany({ previousAdvisorEmail: legacyEmail }, { $set: { previousAdvisorEmail: advisorReferenceEmail } });
    await AdvisorAssignment.updateMany({ performedByEmail: legacyEmail }, { $set: { performedByEmail: normalizedEmail } });
    await AdvisorRosterEvent.updateMany({ advisorEmail: legacyEmail }, { $set: { advisorEmail: advisorReferenceEmail } });
    await AdvisorRosterEvent.updateMany({ performedByEmail: legacyEmail }, { $set: { performedByEmail: normalizedEmail } });
    await ScheduleHistory.updateMany({ staffEmail: legacyEmail }, { $set: { staffEmail: normalizedEmail } });
    await StudentSchedule.updateMany({ reviewedBy: legacyEmail }, { $set: { reviewedBy: normalizedEmail } });
  }

  // Aly was previously seeded as the advising student using the email now
  // assigned to the normal-student Aly account. Move that legacy record first
  // so the unique email index cannot collide during the normal upsert.
}

async function seedCoursesAndCurriculum({ requiredOnly = false } = {}) {
  const requiredCourseCodes = new Set(requirements.filter((item) => item.kind === 'course' && item.courseCode).map((item) => item.courseCode));
  const courseSource = requiredOnly ? courses.filter((item) => requiredCourseCodes.has(item.code)) : courses;
  const preparedCourses = courseSource.map((item) => {
    const placements = requirements.filter((requirement) => requirement.courseCode === item.code);
    const majors = [...new Set(placements.map((requirement) => requirement.major).filter((major) => major !== 'ALL'))];
    return { ...item, faculty: 'MET', major: majors.length ? majors.join(' / ') : (item.major || 'MET'), ...(placements.length ? { recommendedSemester: Math.min(...placements.map((requirement) => requirement.semester)) } : {}), offeringSeasons: item.offeringSeasons || [] };
  });
  await Course.bulkWrite(preparedCourses.map((item) => ({ updateOne: { filter: { code: item.code }, update: { $set: item }, upsert: true } })));
  await CurriculumRequirement.bulkWrite(requirements.map((item) => {
    const normalized = { ...item, appliesTo: item.appliesTo || 'all' };
    return { updateOne: { filter: { key: item.key }, update: { $set: normalized }, upsert: true } };
  }));
  return preparedCourses.length;
}

async function seedUsersAndCurriculum() {
  await migrateLegacyStaffIdentities();
  await User.bulkWrite(users.map((user) => ({ updateOne: { filter: userSeedFilter(user), update: { $set: user }, upsert: true } })));
  await seedCoursesAndCurriculum();
  await Course.bulkWrite(requirementTestCourses.map((item) => ({ updateOne: { filter: { code: item.code }, update: { $set: item }, upsert: true } })));
}

async function seedTerms(specs = termSpecs, preserveExisting = false) {
  const termsByName = new Map();
  for (const spec of specs) {
    let term = await AcademicTerm.findOne({ name: spec.name });
    if (!term) {
      const id = spec.name === 'Winter 2027' ? new mongoose.Types.ObjectId('6ac122b7d74b0a6c480ccda1') : new mongoose.Types.ObjectId();
      term = new AcademicTerm({ _id: id, ...spec });
    } else if (!preserveExisting) Object.assign(term, spec);
    await term.save();
    termsByName.set(spec.name, term);
  }
  return termsByName;
}

async function upsertEvaluationOffering(courseCode, term, slot, instructors, eligibleSemesters = [5]) {
  const course = await Course.findOne({ code: courseCode });
  if (!course) throw new Error(`Evaluation course ${courseCode} is missing`);
  return CourseOffering.findOneAndUpdate(
    { course: course._id, term: term._id },
    { $setOnInsert: { course: course._id, term: term._id, instructors, eligibleMajors: ['CS'], eligibleSemesters, published: true, slots: [{ type: 'lecture', groupNumber: '1', ...slot, assignedStudentCount: 0 }] } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
}

async function seedRequirementEvaluationData(termsByName) {
  const fixtureStudents = users.filter((user) => requirementTestStudentIds.has(user.studentId));
  await User.bulkWrite(fixtureStudents.map((user) => ({ updateOne: { filter: userSeedFilter(user), update: { $set: user }, upsert: true } })));
  await Course.bulkWrite(requirementTestCourses.map((item) => ({ updateOne: { filter: { code: item.code }, update: { $set: item }, upsert: true } })));
  // bulkWrite does not apply mongoose schema defaults; write the documented default
  // so the seeded curriculum and the advising eligibility query use the same scope.
  await CurriculumRequirement.bulkWrite(requirements.map((item) => {
    const normalized = { ...item, appliesTo: item.appliesTo || 'all' };
    return { updateOne: { filter: { key: item.key }, update: { $set: normalized }, upsert: true } };
  }));

  const source = termsByName?.get('Winter 2027') || await AcademicTerm.findOne({ name: 'Winter 2027' });
  const target = termsByName?.get('Spring 2027') || await AcademicTerm.findOne({ name: 'Spring 2027' });
  if (!source || !target) throw new Error('Run the normal term seed before the requirements evaluation fixtures');

  await upsertEvaluationOffering('TEST 999', source, { day: 'Sunday', startTime: '22:00', endTime: '23:00', room: 'A1.101', maximumCapacity: 18 }, ['Fixture Shared Instructor']);
  await upsertEvaluationOffering('TEST 995', source, { day: 'Monday', startTime: '22:00', endTime: '23:00', room: 'A1.102', maximumCapacity: 16 }, ['Fixture Independent Instructor']);
  await upsertEvaluationOffering('TEST 998', target, { day: 'Sunday', startTime: '22:00', endTime: '23:00', room: 'A1.101', maximumCapacity: 20 }, ['Fixture Shared Instructor']);
  await upsertEvaluationOffering('TEST 997', target, { day: 'Tuesday', startTime: '20:00', endTime: '21:00', room: 'A1.103', maximumCapacity: 20 });
  await upsertEvaluationOffering('TEST 996', target, { day: 'Wednesday', startTime: '20:00', endTime: '21:00', room: 'A1.104', maximumCapacity: 20 });

  const repeatCourse = await Course.findOne({ code: 'CSEN 102' });
  const repeatOffering = await CourseOffering.findOne({ course: repeatCourse._id, term: target._id });
  if (!repeatOffering) throw new Error('CSEN 102 has no Spring 2027 offering');
  await CourseOffering.updateOne({ _id: repeatOffering._id }, { $addToSet: { eligibleSemesters: 8 } });

  const applicableRequirements = await CurriculumRequirement.find({ major: { $in: ['CS', 'ALL'] }, semester: { $lte: 6 }, kind: 'course', courseCode: { $exists: true, $ne: '' }, appliesTo: { $in: ['all', 'advisingStudent'] } }).select('courseCode').lean();
  const requiredCodes = [...new Set(applicableRequirements.map((row) => row.courseCode))];
  if (requiredCodes.length < 3) throw new Error('At least three first-six-semester CS curriculum courses are needed for these fixtures');
  const passedHistory = requiredCodes.map((courseCode, index) => ({ courseCode, grade: '3.0', semesterTaken: Math.min(6, Math.floor(index / 5) + 1), academicYear: '2023/2024', season: 'Winter', attempt: 'regular', status: 'completed' }));
  passedHistory.push(
    { courseCode: 'AS 102', grade: '3.0', semesterTaken: 3, academicYear: '2024/2025', season: 'Winter', status: 'completed' },
    { courseCode: 'RPW 401', grade: '3.0', semesterTaken: 4, academicYear: '2024/2025', season: 'Spring', status: 'completed' }
  );
  const eligibleTranscript = [...passedHistory, { courseCode: 'CSEN 102', grade: '1.7', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', attempt: 'secondMakeup', status: 'completed' }];
  const failedCodes = requiredCodes.slice(0, 3);
  const ineligibleTranscript = [
    ...passedHistory.filter((item) => !failedCodes.includes(item.courseCode)),
    ...failedCodes.map((courseCode, index) => ({ courseCode, grade: '1.0', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', attempt: 'regular', status: 'completed', completionDate: new Date(`2023-12-${10 + index}T00:00:00Z`) }))
  ];
  await Promise.all([
    User.updateOne({ studentId: '61-2401' }, { $set: { transcript: eligibleTranscript } }),
    User.updateOne({ studentId: '61-2402' }, { $set: { transcript: [] } }),
    User.updateOne({ studentId: '61-2403' }, { $set: { transcript: ineligibleTranscript } }),
    User.updateOne({ studentId: '61-2404' }, { $set: { transcript: [] } })
  ]);

  const eligible = await User.findOne({ studentId: '61-2401' });
  const noPreferences = await User.findOne({ studentId: '61-2402' });
  await SchedulingPreference.findOneAndUpdate(
    { student: eligible._id, term: target._id },
    { $set: { items: [{ kind: 'preferredTime', startTime: '09:00', endTime: '13:00', priority: 1 }, { kind: 'preferredDay', day: 'Monday', priority: 2 }], note: 'Prefer morning classes and Monday where possible.' } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
  await SchedulingPreference.deleteMany({ student: noPreferences._id, term: target._id });
}

async function seedOfferingsAndTemplates(termsByName, { requiredOnly = false } = {}) {
  const winter = termsByName.get('Winter 2027');
  const batches = [];
  for (const major of ['CS', 'DMET']) for (let semester = 1; semester <= 10; semester += 1) {
    const courseCodes = requirements.filter((item) => item.semester === semester && ['ALL', major].includes(item.major) && item.kind === 'course' && item.courseCode).map((item) => item.courseCode);
    batches.push({ major, semester, courseCodes: [...new Set(courseCodes)] });
  }
  const requiredCourseCodes = new Set(requirements.filter((item) => item.kind === 'course' && item.courseCode).map((item) => item.courseCode));
  const courseSource = requiredOnly ? courses.filter((course) => requiredCourseCodes.has(course.code)) : courses;
  const courseDocs = await Course.find({ code: { $in: courseSource.map((course) => course.code) } }).lean();
  const courseByCode = new Map(courseDocs.map((course) => [course.code, course]));
  const typesByCode = new Map(courseDocs.map((course) => [course.code, Object.entries(course.contactHours || {}).filter(([, hours]) => hours > 0).map(([type]) => type)]));
  const positions = timetablePositionMap(batches, typesByCode);
  const eligibility = new Map();
  for (const { major, semester, courseCodes } of batches) for (const code of courseCodes) {
    if (!eligibility.has(code)) eligibility.set(code, { majors: new Set(), semesters: new Set() });
    eligibility.get(code).majors.add(major);
    eligibility.get(code).semesters.add(semester);
  }

  const offeringRows = [];
  for (const term of termsByName.values()) for (const course of courseDocs) {
    if (course.offeringSeasons?.length && !course.offeringSeasons.includes(term.season)) continue;
    const types = typesByCode.get(course.code)?.length ? typesByCode.get(course.code) : ['lecture'];
    const start = positions.get(course.code) || 0;
    const eligible = eligibility.get(course.code);
    const slots = ['1', '2'].flatMap((groupNumber) => types.map((type, i) => slotAt(start + i, groupNumber, course.code, type)));
    offeringRows.push({ course, term, types, start, eligible, slots });
  }
  await CourseOffering.bulkWrite(offeringRows.map(({ course, term, eligible, slots }) => ({
    updateOne: { filter: { course: course._id, term: term._id }, update: { $setOnInsert: {
      course: course._id, term: term._id, instructors: [`Instructor ${course.code}`],
      eligibleMajors: eligible ? [...eligible.majors] : ['CS', 'DMET'], eligibleSemesters: eligible ? [...eligible.semesters] : [],
      published: term.name !== 'Winter 2026' && !(term.name === 'Summer 2027' && course.code === 'CSEN 515'), slots
    } }, upsert: true }
  })));
  const offerings = await CourseOffering.find({ course: { $in: courseDocs.map((course) => course._id) }, term: { $in: [...termsByName.values()].map((term) => term._id) } });
  const offeringByCourseTerm = new Map();
  const offeringUpdates = [];
  for (const offering of offerings) {
    const course = courseDocs.find((item) => String(item._id) === String(offering.course));
    const term = [...termsByName.values()].find((item) => String(item._id) === String(offering.term));
    if (!course || !term) continue;
    const { eligible, types, start } = offeringRows.find((row) => String(row.course._id) === String(course._id) && String(row.term._id) === String(term._id));
    offering.published = term.name !== 'Winter 2026' && !(term.name === 'Summer 2027' && course.code === 'CSEN 515');
    offering.instructors = [...new Set([...(offering.instructors || []), `Instructor ${course.code}`])];
    if (eligible) {
      offering.eligibleMajors = [...new Set([...(offering.eligibleMajors || []), ...eligible.majors])];
      offering.eligibleSemesters = [...new Set([...(offering.eligibleSemesters || []), ...eligible.semesters])];
    }
    for (const groupNumber of ['1', '2']) for (const [i, type] of types.entries()) {
      const expectedSlot = slotAt(start + i, groupNumber, course.code, type);
      const existingSlot = offering.slots.find((slot) => slot.groupNumber === groupNumber && slot.type === type);
      if (!existingSlot) offering.slots.push(expectedSlot);
      else Object.assign(existingSlot, {
        day: expectedSlot.day, startTime: expectedSlot.startTime, endTime: expectedSlot.endTime,
        room: expectedSlot.room, maximumCapacity: Math.max(existingSlot.maximumCapacity || 0, 30)
      });
    }
    // Older fixture runs can leave extra groups with empty or placeholder room strings.
    // Keep their slot IDs and assign a stable, valid seed room before saving counts.
    offering.slots.forEach((slot, index) => { slot.room = seedRoomCode(course.code, slot, index); });
    offeringByCourseTerm.set(`${course._id}:${term._id}`, offering);
    offeringUpdates.push({ updateOne: { filter: { _id: offering._id }, update: { $set: {
      published: offering.published, instructors: offering.instructors, eligibleMajors: offering.eligibleMajors,
      eligibleSemesters: offering.eligibleSemesters, slots: offering.slots
    } } } });
  }
  if (offeringUpdates.length) await CourseOffering.bulkWrite(offeringUpdates);

  const templates = new Map();
  const templateTerms = requiredOnly ? [...termsByName.values()] : [winter];
  for (const templateTerm of templateTerms) for (const { major, semester, courseCodes } of batches) {
    // Semester 8 is represented by a bachelor-project requirement rather than
    // catalogue courses in this branch, so there is no schedulable template to build.
    if (!courseCodes.length) continue;
    const typesForTemplate = courseCodes.map((code) => {
      const course = courseByCode.get(code);
      if (!course) throw new Error(`Curriculum course ${code} is missing`);
      const types = typesByCode.get(code)?.length ? typesByCode.get(code) : ['lecture'];
      return { code, course, types };
    });
    for (const groupNumber of ['1', '2']) {
      const studyGroup = `${semester}${semester === 1 ? 'st' : semester === 2 ? 'nd' : semester === 3 ? 'rd' : 'th'} Semester - Group ${groupNumber}`;
      const entries = [];
      for (const { code, course, types } of typesForTemplate) {
        const offering = offeringByCourseTerm.get(`${course._id}:${templateTerm._id}`);
        if (!offering) throw new Error(`No ${templateTerm.name} offering exists for ${code}`);
        for (const type of types) {
          const slot = offering.slots.find((item) => item.type === type && item.groupNumber === groupNumber);
          if (!slot) throw new Error(`Missing ${type} group ${groupNumber} for ${code}`);
          entries.push({ course: course._id, offering: offering._id, slot: slot._id });
        }
      }
      const template = await StandardScheduleTemplate.findOneAndUpdate(
        { major, semester, studyGroup, term: templateTerm._id }, { $set: { entries } },
        { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
      );
      templates.set(requiredOnly ? `${templateTerm.name}:${major}:${semester}:${groupNumber}` : `${major}:${semester}:${groupNumber}`, template);
    }
  }
  return { courseByCode, templates, winter };
}

async function seedSchedules(templates, winter) {
  const specifications = [
    { studentId: '61-2001', major: 'CS', semester: 5, group: '1', type: 'standard', status: 'processed' },
    { studentId: '61-2410', major: 'CS', semester: 5, group: '1', type: 'standard', status: 'processed' },
    { studentId: '61-2002', major: 'DMET', semester: 5, group: '2', type: 'standard', status: 'processed' },
    { studentId: '61-2003', major: 'CS', semester: 5, group: '2', type: 'standard', status: 'processed' },
    { studentId: '61-2101', major: 'CS', semester: 5, group: '1', type: 'advising', status: 'readyForStudentReview' },
    { studentId: '61-2412', major: 'CS', semester: 5, group: '1', type: 'advising', status: 'readyForStudentReview' },
    { studentId: '61-2411', major: 'CS', semester: 5, group: '1', type: 'advising', status: 'readyForStudentReview' },
    { studentId: '61-2407', major: 'CS', semester: 9, group: '1', type: 'advising', status: 'draft' },
    { studentId: '61-2408', major: 'CS', semester: 5, group: '1', type: 'advising', status: 'draft' },
    { studentId: '61-2102', major: 'CS', semester: 5, group: '2', type: 'advising', status: 'draft' },
    { studentId: '61-2107', major: 'DMET', semester: 7, group: '2', type: 'advising', status: 'processed' }
  ];
  for (const spec of specifications) {
    const student = await User.findOne({ studentId: spec.studentId });
    const template = templates.get(`${spec.major}:${spec.semester}:${spec.group}`);
    if (!student || !template) throw new Error(`Unable to resolve schedule fixture for ${spec.studentId}`);
    let entries = template.entries.map((entry) => ({ course: entry.course, offering: entry.offering, slot: entry.slot }));
    let blockingIssues = [];
    if (spec.studentId === '61-2102') {
      const math501 = await Course.findOne({ code: 'MATH 501' }).select('_id').lean();
      if (!math501) throw new Error('Unable to prepare the MATH 501 advising fixture for 61-2102');
      entries = entries.filter((entry) => String(entry.course) !== String(math501._id));
      blockingIssues = ['MATH 501 is missing a lecture group', 'MATH 501 is missing a tutorial group'];
    }
    await StudentSchedule.findOneAndUpdate(
      { student: student._id, term: winter._id, scheduleType: spec.type, status: spec.status },
      { $set: { entries, blockingIssues, reviewedBy: spec.status === 'draft' ? undefined : 'nour.elmasry@guc.edu.eg', reviewedAt: spec.status === 'draft' ? undefined : new Date('2026-10-01T09:00:00Z') } },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );
    if (spec.status === 'readyForStudentReview') await User.updateOne({ _id: student._id }, { $set: { workflowStatus: 'Ready for Student Review', scheduleStatus: 'Ready for Student Review', blockingStep: 'Student review pending' } });
    if (spec.type === 'advising' && spec.status === 'draft') await User.updateOne({ _id: student._id }, { $set: { workflowStatus: 'Draft', scheduleStatus: 'Draft', blockingStep: 'Complete course selection' } });
    if (spec.type === 'standard') await User.updateOne({ _id: student._id }, { $set: { workflowStatus: 'Schedule Assigned', scheduleStatus: 'Schedule Assigned', blockingStep: 'None' } });
  }
  const reservations = await StudentSchedule.find({ term: winter._id }).select('student entries').lean();
  const counts = new Map();
  for (const schedule of reservations) for (const entry of schedule.entries) {
    const key = `${entry.offering}:${entry.slot}`;
    if (!counts.has(key)) counts.set(key, new Set());
    counts.get(key).add(String(schedule.student));
  }
  const managedCourseIds = await Course.distinct('_id', { code: { $in: courses.map((course) => course.code) } });
  for (const offering of await CourseOffering.find({ term: winter._id, course: { $in: managedCourseIds } })) {
    for (const slot of offering.slots) slot.assignedStudentCount = counts.get(`${offering._id}:${slot._id}`)?.size || 0;
    await offering.save();
  }
}

async function seedBachelorProjectEligibilityFixture(winter) {
  const student = await User.findOne({ studentId: '61-2405' });
  if (!student) throw new Error('Bachelor-project eligibility fixture account is missing');

  const matchesMajor = (course) => String(course.major || '').split('/').map((major) => major.trim()).includes(student.major) || !['CS', 'DMET'].includes(course.major);
  const coursesForCheck = await Course.find({}).select('code name major recommendedSemester').lean();
  const required = coursesForCheck.filter((course) => matchesMajor(course) && course.recommendedSemester >= 1 && course.recommendedSemester <= 6);
  const english = coursesForCheck.filter((course) => matchesMajor(course) && /english|\beng\b|rpw/i.test(`${course.code} ${course.name}`));
  const completedCodes = [...new Set([...required, ...english].map((course) => course.code))];
  const completedSet = new Set(completedCodes);
  if (required.some((course) => !completedSet.has(course.code)) || english.some((course) => !completedSet.has(course.code))) {
    throw new Error('Bachelor-project fixture transcript does not satisfy the eligibility rules');
  }

  student.transcript = completedCodes.map((courseCode) => {
    const course = coursesForCheck.find((item) => item.code === courseCode);
    const semesterTaken = course.recommendedSemester >= 1 && course.recommendedSemester <= 6 ? course.recommendedSemester : 1;
    return {
      courseCode,
      grade: '3.0',
      semesterTaken,
      academicYear: `${2020 + semesterTaken}/${2021 + semesterTaken}`,
      season: semesterTaken % 2 === 0 ? 'Spring' : 'Winter',
      attempt: 'regular',
      status: 'completed'
    };
  });
  await student.save();

  await StudentSchedule.findOneAndUpdate(
    { student: student._id, term: winter._id, scheduleType: 'advising' },
    { $set: { status: 'draft', entries: [], blockingIssues: [], slotChangeRequests: [] }, $unset: { bachelorProjectSeason: 1 } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
}

async function seedRequirementCoverageFixtures(termsByName, winter) {
  const spring = termsByName.get('Spring 2027');
  const summer = termsByName.get('Summer 2027');
  const alyNormal = await User.findOne({ email: 'aly.elamragy@student.guc.edu.eg', role: 'normalStudent' });
  const swapRequester = await User.findOne({ studentId: '61-2003' });
  const alyAdvisor = await User.findOne({ email: 'salma.hassan@guc.edu.eg' });
  const coordinator = await User.findOne({ email: 'nour.elmasry@guc.edu.eg' });
  const administrator = await User.findOne({ email: 'essam.ghaleb@student.guc.edu.eg' });
  const advisingAly = await User.findOne({ email: 'zeyad.abdelhamid@student.guc.edu.eg' });
  const mina = await User.findOne({ studentId: '61-2411' });
  const mandatoryStudent = await User.findOne({ studentId: '61-2403' });
  const readyPlanStudent = await User.findOne({ studentId: '61-2407' });
  const readyPlanAdvisor = readyPlanStudent && await User.findOne({ email: readyPlanStudent.assignedAdvisorEmail, role: 'advisor', isActive: true });
  if (!spring || !summer || !alyNormal || !swapRequester || !alyAdvisor || !coordinator || !administrator || !advisingAly || !mina || !mandatoryStudent || !readyPlanStudent || !readyPlanAdvisor) {
    throw new Error('One or more requirement coverage fixture accounts or terms are missing');
  }

  const normalSchedule = await StudentSchedule.findOne({ student: alyNormal._id, term: winter._id, scheduleType: 'standard', status: 'processed' });
  const swapSchedule = await StudentSchedule.findOne({ student: swapRequester._id, term: winter._id, scheduleType: 'standard', status: 'processed' });
  if (!normalSchedule || !swapSchedule) throw new Error('Processed standard schedules are required for the swap fixture');
  const swapCourseDocs = await Course.find({ _id: { $in: swapSchedule.entries.map((entry) => entry.course) } }).select('code').lean();
  const subjectCodes = swapCourseDocs.map((course) => course.code).sort();
  await WholeScheduleSwapRequest.findOneAndUpdate(
    { requester: swapRequester._id, term: winter._id },
    { $set: {
      requester: swapRequester._id, term: winter._id, currentGroup: swapRequester.studyGroup,
      desiredGroups: [alyNormal.studyGroup], currentSchedule: swapSchedule.entries.map((entry) => ({ course: entry.course, offering: entry.offering, slot: entry.slot })),
      subjectCodes, status: 'Open', expiresAt: winter.wholeScheduleSwapDeadline
    } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );

  const planCourses = await Course.find({ code: { $in: ['CSEN 601', 'CSEN 602', 'CSEN 603', 'CSEN 604'] } }).select('_id code').lean();
  if (planCourses.length !== 4) throw new Error('Graduation-plan course fixture is incomplete');
  const planAssignments = planCourses.map((course, index) => ({ course: course._id, term: index < 2 ? spring._id : summer._id }));
  const createPlanFixture = async (student, status, extras = {}) => GraduationPlan.findOneAndUpdate(
    { student: student._id },
    { $set: {
      student: student._id, createdBy: alyAdvisor._id, updatedBy: alyAdvisor._id, status, assignments: planAssignments,
      waivedCourseCodes: [], allowedCreditHours: 24, ...extras
    } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
  await createPlanFixture(advisingAly, 'draft');
  await createPlanFixture(mina, 'submitted', { submittedBy: alyAdvisor._id, submittedAt: new Date('2026-10-03T08:00:00Z') });
  const submittedStudent = await User.findOne({ studentId: '61-2101' });
  await GraduationPlan.findOneAndUpdate(
    { student: submittedStudent._id },
    { $set: {
      student: submittedStudent._id, createdBy: alyAdvisor._id, updatedBy: coordinator._id, submittedBy: alyAdvisor._id,
      status: 'accepted', submittedAt: new Date('2026-10-01T08:00:00Z'), decidedBy: coordinator._id,
      decidedAt: new Date('2026-10-04T08:00:00Z'), decisionNote: 'Fixture: graduation plan approved.',
      assignments: planAssignments, waivedCourseCodes: [], allowedCreditHours: 24
    } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );

  const graduationRequirements = await CurriculumRequirement.find({
    major: { $in: ['CS', 'ALL'] }, kind: 'course', courseCode: { $exists: true, $ne: '' },
    appliesTo: { $in: ['all', 'advisingStudent'] }
  }).select('courseCode semester').lean();
  const graduationTranscript = [...new Map(graduationRequirements.map((item) => [item.courseCode, item])).values()]
    .map((item) => ({ courseCode: item.courseCode, grade: '3.0', semesterTaken: item.semester || 1, academicYear: '2024/2025', season: 'Winter', status: 'completed' }));
  graduationTranscript.push(
    { courseCode: 'CSEN 901', grade: 'F', semesterTaken: 9, academicYear: '2025/2026', season: 'Winter', status: 'completed' },
    { courseCode: 'CSEN 903', grade: 'F', semesterTaken: 9, academicYear: '2025/2026', season: 'Winter', status: 'completed' }
  );
  await User.updateOne({ _id: readyPlanStudent._id }, { $set: { transcript: graduationTranscript } });
  const finalCourses = await Course.find({ code: { $in: ['CSEN 901', 'CSEN 903'] } }).select('_id code').lean();
  if (finalCourses.length !== 2) throw new Error('Ready graduation-plan fixture courses are missing');
  await GraduationPlan.findOneAndUpdate(
    { student: readyPlanStudent._id },
    { $set: {
      student: readyPlanStudent._id, createdBy: readyPlanAdvisor._id, updatedBy: readyPlanAdvisor._id,
      status: 'draft', submittedAt: null, submittedBy: null, decidedBy: null, decidedAt: null, decisionNote: '',
      assignments: [
        { course: finalCourses.find((course) => course.code === 'CSEN 901')._id, term: spring._id },
        { course: finalCourses.find((course) => course.code === 'CSEN 903')._id, term: summer._id }
      ],
      waivedCourseCodes: [], allowedCreditHours: 24
    } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );

  const youssef = await User.findOne({ studentId: '61-2102' });
  const youssefAdvisor = youssef && await User.findOne({ email: youssef.assignedAdvisorEmail, role: 'advisor', isActive: true });
  if (!youssef || !youssefAdvisor) throw new Error('Youssef and his assigned advisor are required for the graduation-plan fixture');
  const youssefRequirements = await CurriculumRequirement.find({
    major: { $in: ['CS', 'ALL'] }, kind: 'course', courseCode: { $exists: true, $ne: '' },
    appliesTo: { $in: ['all', 'advisingStudent'] }
  }).select('courseCode semester').lean();
  const semesterByCode = new Map();
  for (const item of youssefRequirements) {
    const code = String(item.courseCode).toUpperCase();
    semesterByCode.set(code, Math.min(semesterByCode.get(code) ?? Infinity, Number(item.semester) || 1));
  }
  const passedCodes = [...semesterByCode].filter(([, semester]) => semester < Number(youssef.currentSemester)).map(([code]) => code);
  const youssefTranscript = passedCodes.map((courseCode) => ({
    courseCode, grade: '3.0', semesterTaken: semesterByCode.get(courseCode) || 5,
    academicYear: '2024/2025', season: 'Winter', status: 'completed'
  }));
  await User.updateOne({ _id: youssef._id }, { $set: { transcript: youssefTranscript } });

  const plannedCodes = [...semesterByCode]
    .filter(([, semester]) => semester >= Number(youssef.currentSemester))
    .map(([code, semester]) => ({ code, semester }));
  const plannedCourses = await Course.find({ code: { $in: plannedCodes.map((item) => item.code) } }).select('_id code creditHours prerequisiteCodes').lean();
  const plannedCourseByCode = new Map(plannedCourses.map((course) => [String(course.code).toUpperCase(), course]));
  const summerOnlyCodes = new Set(['DMET 602', 'CSEN 604']);
  const youssefAssignments = plannedCodes.map(({ code, semester }) => {
    const course = plannedCourseByCode.get(code);
    if (!course) throw new Error(`Graduation-plan course ${code} is missing from the catalogue`);
    return { course: course._id, term: semester >= 7 || summerOnlyCodes.has(code) ? summer._id : spring._id };
  });
  const assignedHours = new Map([[String(spring._id), 0], [String(summer._id), 0]]);
  for (const assignment of youssefAssignments) {
    const course = plannedCourses.find((item) => String(item._id) === String(assignment.course));
    assignedHours.set(String(assignment.term), (assignedHours.get(String(assignment.term)) || 0) + Number(course?.creditHours || 0));
  }
  if ([...assignedHours.values()].some((hours) => hours > 30)) throw new Error('Youssef graduation-plan fixture exceeds his 30-credit term allowance');
  const planTermByCode = new Map(plannedCodes.map(({ code, semester }) => [code, String((semester >= 7 || summerOnlyCodes.has(code) ? summer : spring)._id)]));
  const termStartById = new Map([[String(spring._id), spring.termStart], [String(summer._id), summer.termStart]]);
  const passedCodeSet = new Set(passedCodes);
  for (const course of plannedCourses) for (const prerequisite of course.prerequisiteCodes || []) {
    const code = String(course.code).toUpperCase();
    const prerequisiteCode = String(prerequisite).toUpperCase();
    const prerequisiteTerm = planTermByCode.get(prerequisiteCode);
    const courseTerm = planTermByCode.get(code);
    if (!passedCodeSet.has(prerequisiteCode) && (!prerequisiteTerm || !courseTerm || termStartById.get(prerequisiteTerm) >= termStartById.get(courseTerm))) {
      throw new Error(`Youssef graduation-plan fixture schedules ${code} before prerequisite ${prerequisiteCode}`);
    }
  }
  await GraduationPlan.findOneAndUpdate(
    { student: youssef._id },
    { $set: {
      student: youssef._id, createdBy: youssefAdvisor._id, updatedBy: youssefAdvisor._id,
      status: 'draft', submittedAt: null, submittedBy: null, decidedBy: null, decidedAt: null, decisionNote: '',
      assignments: youssefAssignments, waivedCourseCodes: [], allowedCreditHours: 30
    } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );

  const failedCode = mandatoryStudent.transcript?.find((item) => ['1.0', 'F', '0'].includes(item.grade))?.courseCode;
  const mandatoryCourse = failedCode && await Course.findOne({ code: failedCode }).select('_id code').lean();
  if (!mandatoryCourse) throw new Error('Mandatory-course-removal fixture needs a failed transcript course');
  await StudentActionRequest.findOneAndUpdate(
    { student: mandatoryStudent._id, type: 'mandatoryCourseRemoval', 'mandatoryCourseRemoval.course': mandatoryCourse._id },
    { $set: {
      student: mandatoryStudent._id, studentId: mandatoryStudent.studentId, type: 'mandatoryCourseRemoval',
      details: 'Fixture: request removal after a documented failed attempt.', status: 'requiresAction',
      mandatoryCourseRemoval: { course: mandatoryCourse._id, courseCode: mandatoryCourse.code, reasonType: 'firstMakeup' },
      requestedBy: { user: alyAdvisor._id, name: alyAdvisor.fullName, email: alyAdvisor.email, role: 'advisor' }
    } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
  await Notification.findOneAndUpdate(
    { user: administrator._id, dedupeKey: 'fixture-coordinator-review-requests' },
    { $setOnInsert: {
      user: administrator._id, dedupeKey: 'fixture-coordinator-review-requests',
      title: 'Evaluation requests available', message: 'Seeded mandatory-removal and graduation-plan records are ready for review.',
      isRead: false, createdAt: new Date('2026-10-04T08:00:00Z')
    } },
    { upsert: true }
  );
  return { swapRequests: 1, graduationPlans: 5, exitExamRequests: 0, mandatoryRemovalRequests: 1 };
}

async function seedProfilesAndAudit(termsByName, winter) {
  const completed = [
    { courseCode: 'CSEN 102', grade: '3.7', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'MATH 103', grade: '2.0', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'MATH 103', grade: '2.7', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', attempt: 'firstMakeup', status: 'completed' },
    { courseCode: 'CSEN 202', grade: '3.3', semesterTaken: 2, academicYear: '2023/2024', season: 'Spring', attempt: 'regular', status: 'completed' }
  ];
  const current = { courseCode: 'CSEN 301', grade: '', semesterTaken: 3, academicYear: '2026/2027', season: 'Winter', attempt: 'regular', status: 'current' };
  await User.updateOne({ studentId: '61-2101' }, { $set: { transcript: [...completed, current] } });
  await User.updateOne({ studentId: '61-2103' }, { $set: { transcript: [
    { courseCode: 'CSEN 102', grade: '2.7', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', status: 'completed' },
    { courseCode: 'CSEN 202', grade: '3.0', semesterTaken: 2, academicYear: '2024/2025', season: 'Spring', status: 'completed' }
  ] } });

  const mariam = await User.findOne({ studentId: '61-2101' });
  const noticeFixtures = [
    ['6ac122b7d74b0a6c480ccda5', mariam._id, 'Schedule ready for review', 'Your advising schedule is ready to review.', false],
    ['6ac122b7d74b0a6c480ccda6', mariam._id, 'Welcome', 'Your advising profile is ready.', true]
  ];
  for (const [id, user, title, message, isRead] of noticeFixtures) await Notification.findOneAndUpdate(
    { _id: new mongoose.Types.ObjectId(id) }, { $setOnInsert: { user, title, message, isRead, createdAt: new Date('2026-10-01T08:00:00Z') } }, { upsert: true }
  );

  const walletFixtures = [
    ['6ac122b7d74b0a6c480ccda7', 'refund', 500, 'payment', 'fixture-refund-001', 'Seed wallet credit', 500, '2026-09-01T08:00:00Z'],
    ['6ac122b7d74b0a6c480ccda8', 'payment', 125, 'request', 'fixture-request-001', 'Seed request payment', 375, '2026-09-02T08:00:00Z']
  ];
  for (const [id, type, amount, relatedType, relatedId, description, balanceAfter, createdAt] of walletFixtures) await WalletTransaction.findOneAndUpdate(
    { _id: new mongoose.Types.ObjectId(id) }, { $setOnInsert: { user: mariam._id, type, amount, relatedType, relatedId, description, balanceAfter, createdAt: new Date(createdAt) } }, { upsert: true }
  );

  const preferenceItems = [
    { kind: 'preferredDay', day: 'Monday', priority: 1 },
    { kind: 'avoidedDay', day: 'Friday', priority: 2 },
    { kind: 'dayOff', day: 'Sunday', priority: 3 },
    { kind: 'preferredTime', startTime: '09:00', endTime: '13:00', priority: 4 },
    { kind: 'avoidedTime', day: 'Tuesday', startTime: '15:00', endTime: '18:00', priority: 5 },
    { kind: 'preferredGroup', group: 'Group 1', priority: 6 }
  ];
  await SchedulingPreference.findOneAndUpdate(
    { student: mariam._id, term: winter._id }, { $set: { items: preferenceItems, note: 'Prefer morning classes; keep one day free where possible.' } }, { upsert: true, returnDocument: 'after', runValidators: true }
  );
  const closedTerm = termsByName.get('Winter 2026');
  await SchedulingPreference.findOneAndUpdate(
    { student: mariam._id, term: closedTerm._id }, { $set: { items: [{ kind: 'preferredGroup', group: 'Group 2', priority: 1 }], note: 'Historical preferences for deadline-closed term.' } }, { upsert: true, returnDocument: 'after', runValidators: true }
  );

  const assignmentSpecs = [
    ['6ac122b7d74b0a6c480ccda9', '61-2101', 'assigned', 'salma.hassan@guc.edu.eg', null, 'Initial fixture assignment'],
    ['6ac122b7d74b0a6c480ccdb0', '61-2101', 'reassigned', 'dr.khaled.amin@guc.edu.eg', 'salma.hassan@guc.edu.eg', 'Reassigned for history testing']
  ];
  for (const [id, studentId, action, advisorEmail, previousAdvisorEmail, reason] of assignmentSpecs) {
    const student = await User.findOne({ studentId });
    const advisor = await User.findOne({ email: advisorEmail });
    const previous = previousAdvisorEmail ? await User.findOne({ email: previousAdvisorEmail }) : null;
    const date = id.endsWith('9') ? '2026-08-01T08:00:00Z' : '2026-09-01T08:00:00Z';
    await AdvisorAssignment.findOneAndUpdate({ _id: new mongoose.Types.ObjectId(id) }, { $setOnInsert: {
      student: student._id, studentId, action, advisorEmail, advisorName: advisor.fullName,
      ...(previous ? { previousAdvisorEmail, previousAdvisorName: previous.fullName } : {}),
      reason, performedByEmail: 'nour.elmasry@guc.edu.eg', performedByName: 'Nour El Masry', createdAt: new Date(date)
    } }, { upsert: true });
  }
  const demoAdvisor = await User.findOne({ email: 'salma.hassan@guc.edu.eg' });
  const markAdvisee = await User.findOne({ studentId: '61-2411' });
  if (!demoAdvisor || !markAdvisee) throw new Error('Demo advisor fixture is missing');
  await AdvisorAssignment.findOneAndUpdate(
    { student: markAdvisee._id, advisorEmail: demoAdvisor.email, action: 'assigned' },
    { $setOnInsert: {
      student: markAdvisee._id, studentId: markAdvisee.studentId, advisorEmail: demoAdvisor.email, advisorName: demoAdvisor.fullName,
      action: 'assigned', reason: 'Seeded demo assignment for advisor account setup',
      performedByEmail: 'nour.elmasry@guc.edu.eg', performedByName: 'Nour El Masry', createdAt: new Date('2026-10-01T08:00:00Z')
    } },
    { upsert: true }
  );
  await Notification.findOneAndUpdate(
    { user: demoAdvisor._id, dedupeKey: 'fixture-advisor-assignment-61-2411' },
    { $setOnInsert: {
      user: demoAdvisor._id, dedupeKey: 'fixture-advisor-assignment-61-2411', title: 'Advising student assigned',
      message: `${markAdvisee.fullName} (${markAdvisee.studentId}) has been assigned to you.`,
      isRead: false, createdAt: new Date('2026-10-01T08:00:00Z')
    } },
    { upsert: true }
  );

  const aly = await User.findOne({ email: 'zeyad.abdelhamid@student.guc.edu.eg' });
  const alyStandard = await User.findOne({ email: 'aly.elamragy@student.guc.edu.eg', role: 'normalStudent' });
  const alyAdvisor = await User.findOne({ email: aly?.assignedAdvisorEmail });
  const omarStaff = await User.findOne({ email: 'nour.elmasry@guc.edu.eg' });
  const mohamedAdmin = await User.findOne({ email: 'essam.ghaleb@student.guc.edu.eg' });
  if (!aly || !alyStandard || !alyAdvisor || !omarStaff || !mohamedAdmin) throw new Error('Aly and named staff demo accounts are missing');
  await AdvisorAssignment.findOneAndUpdate(
    { student: aly._id, advisorEmail: alyAdvisor.email, action: 'assigned' },
    { $setOnInsert: {
      student: aly._id, studentId: aly.studentId, advisorEmail: alyAdvisor.email, advisorName: alyAdvisor.fullName,
      action: 'assigned', reason: 'Seeded advising student fixture for end-to-end evaluation',
      performedByEmail: omarStaff.email, performedByName: omarStaff.fullName, createdAt: new Date('2026-10-02T08:00:00Z')
    } },
    { upsert: true }
  );
  await Notification.findOneAndUpdate(
    { user: alyAdvisor._id, dedupeKey: 'fixture-advisor-assignment-61-2412' },
    { $setOnInsert: {
      user: alyAdvisor._id, dedupeKey: 'fixture-advisor-assignment-61-2412', title: 'Advising student assigned',
      message: `${aly.fullName} (${aly.studentId}) has been assigned to you.`, isRead: false, createdAt: new Date('2026-10-02T08:00:00Z')
    } },
    { upsert: true }
  );
  await Notification.findOneAndUpdate(
    { user: aly._id, dedupeKey: 'fixture-student-schedule-review-61-2412' },
    { $setOnInsert: {
      user: aly._id, dedupeKey: 'fixture-student-schedule-review-61-2412', title: 'Schedule ready for review',
      message: 'Your Winter 2027 advising schedule is ready to review.', isRead: false, createdAt: new Date('2026-10-02T08:00:00Z')
    } },
    { upsert: true }
  );
  const alyStandardSchedule = await StudentSchedule.findOne({ student: alyStandard._id, term: winter._id, scheduleType: 'standard', status: 'processed' });
  if (!alyStandardSchedule) throw new Error('Aly normal-student schedule fixture is missing');
  await ScheduleHistory.findOneAndUpdate(
    { student: alyStandard._id, action: 'processed', scheduleVersion: alyStandardSchedule.version, staffEmail: mohamedAdmin.email },
    { $setOnInsert: {
      student: alyStandard._id, studentId: alyStandard.studentId, action: 'processed', scheduleVersion: alyStandardSchedule.version,
      staffName: mohamedAdmin.fullName, staffEmail: mohamedAdmin.email, staffRole: 'administrator', occurredAt: new Date('2026-10-02T08:00:00Z')
    } },
    { upsert: true }
  );

  // Coordinators share workflow notifications. Copy the active seeded coordinator's
  // feed to the added demo coordinator, preserving the same test workflow context.
  const sourceCoordinator = await User.findOne({ email: 'nour.elmasry@guc.edu.eg' });
  const demoCoordinator = await User.findOne({ email: 'mohamed.elsegeeny@student.guc.edu.eg' });
  if (!sourceCoordinator || !demoCoordinator) throw new Error('Coordinator demo notification fixtures are missing');
  const coordinatorNotices = await Notification.find({ user: sourceCoordinator._id }).lean();
  for (const notice of coordinatorNotices) {
    const dedupeKey = `fixture-coordinator-${notice._id}`;
    await Notification.findOneAndUpdate(
      { user: demoCoordinator._id, dedupeKey },
      { $setOnInsert: { user: demoCoordinator._id, title: notice.title, message: notice.message, isRead: notice.isRead, dedupeKey, createdAt: notice.createdAt } },
      { upsert: true }
    );
  }
  if (!coordinatorNotices.length) {
    await Notification.findOneAndUpdate(
      { user: demoCoordinator._id, dedupeKey: 'fixture-coordinator-workflow-overview' },
      { $setOnInsert: {
        user: demoCoordinator._id, dedupeKey: 'fixture-coordinator-workflow-overview',
        title: 'Coordinator demo data ready',
        message: 'Seeded student requests and advising workflows are available for review.',
        isRead: false, createdAt: new Date('2026-10-01T08:00:00Z')
      } },
      { upsert: true }
    );
  }

  const removedAdvisor = await User.findOne({ email: 'dr.hany.naguib@guc.edu.eg' });
  if (removedAdvisor) {
    await AdvisorRosterEvent.findOneAndUpdate({ _id: new mongoose.Types.ObjectId('6ac122b7d74b0a6c480ccdb1') }, { $setOnInsert: {
      advisor: removedAdvisor._id, advisorEmail: removedAdvisor.email, advisorName: removedAdvisor.fullName,
      action: 'added', emailStatus: 'logged', performedByEmail: 'nour.elmasry@guc.edu.eg', performedByName: 'Nour El Masry', createdAt: new Date('2026-07-01T08:00:00Z')
    } }, { upsert: true });
    await AdvisorRosterEvent.findOneAndUpdate({ _id: new mongoose.Types.ObjectId('6ac122b7d74b0a6c480ccdb2') }, { $setOnInsert: {
      advisor: removedAdvisor._id, advisorEmail: removedAdvisor.email, advisorName: removedAdvisor.fullName,
      action: 'removed', unassignedStudentCount: 1, emailStatus: 'logged', performedByEmail: 'nour.elmasry@guc.edu.eg', performedByName: 'Nour El Masry', createdAt: new Date('2026-07-15T08:00:00Z')
    } }, { upsert: true });
  }
}

async function verifyFixtures(terms) {
  const fixtureUsers = await User.find({ email: { $in: users.map((user) => user.email) } }).lean();
  if (fixtureUsers.length !== users.length) throw new Error(`Expected ${users.length} seeded user accounts; found ${fixtureUsers.length}`);
  const students = fixtureUsers.filter((user) => user.studentId);
  const suffix = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th', 6: '6th', 7: '7th', 8: '8th', 9: '9th', 10: '10th' };
  const inconsistentGroups = students.filter((student) => !student.studyGroup?.startsWith(`${suffix[student.currentSemester]} Semester - Group `));
  if (inconsistentGroups.length) throw new Error(`Student semester/group labels are inconsistent: ${inconsistentGroups.map((student) => student.studentId).join(', ')}`);
  const electiveCodes = courses.filter((course) => course.category === 'elective').map((course) => course.code);
  const electiveCount = await Course.countDocuments({ code: { $in: electiveCodes }, category: 'elective' });
  if (electiveCount < 10) throw new Error(`Expected 10 elective catalogue records; found ${electiveCount}`);
  const winter = terms.get('Winter 2027');
  const demoAdvisor = fixtureUsers.find((user) => user.email === 'salma.hassan@guc.edu.eg');
  const markAdvisee = fixtureUsers.find((user) => user.studentId === '61-2411');
  const demoSchedule = markAdvisee && await StudentSchedule.findOne({ student: markAdvisee._id, term: winter._id, scheduleType: 'advising', status: 'readyForStudentReview' }).lean();
  const markAssignment = markAdvisee && await AdvisorAssignment.findOne({ student: markAdvisee._id, advisorEmail: demoAdvisor.email, action: 'assigned' }).lean();
  const advisorNoticeCount = demoAdvisor && await Notification.countDocuments({ user: demoAdvisor._id, dedupeKey: 'fixture-advisor-assignment-61-2411' });
  const coordinator = fixtureUsers.find((user) => user.email === 'mohamed.elsegeeny@student.guc.edu.eg');
  const coordinatorNoticeCount = coordinator && await Notification.countDocuments({ user: coordinator._id });
  if (!demoSchedule || !markAssignment || advisorNoticeCount < 1 || coordinatorNoticeCount < 1) {
    throw new Error('One or more role-based staff demo records are missing');
  }
  const aly = fixtureUsers.find((user) => user.email === 'zeyad.abdelhamid@student.guc.edu.eg');
  const alyNormal = fixtureUsers.find((user) => user.email === 'aly.elamragy@student.guc.edu.eg' && user.role === 'normalStudent');
  const alySchedule = aly && await StudentSchedule.findOne({ student: aly._id, term: winter._id, scheduleType: 'advising', status: 'readyForStudentReview' }).lean();
  const alyAssignment = aly && await AdvisorAssignment.findOne({ student: aly._id, advisorEmail: 'salma.hassan@guc.edu.eg', action: 'assigned' }).lean();
  if (!aly || !alyNormal || !alySchedule || !alyAssignment) throw new Error('Aly advising and normal-student fixtures are missing');
  const templates = await StandardScheduleTemplate.find({ term: winter._id }).populate('entries.offering', 'slots').lean();
  if (templates.length < 36) throw new Error(`Expected two complete groups for 18 schedulable major/semester combinations; found ${templates.length} templates`);
  for (const template of templates) {
    const occupied = [];
    const periodsByDay = new Map();
    for (const entry of template.entries) {
      const slot = entry.offering?.slots?.find((item) => String(item._id) === String(entry.slot));
      if (!slot) throw new Error(`A template for ${template.major} semester ${template.semester} references a missing group`);
      if (occupied.some((other) => other.day === slot.day && other.startTime < slot.endTime && slot.startTime < other.endTime)) throw new Error(`A template for ${template.major} semester ${template.semester} contains an overlapping class`);
      occupied.push(slot);
      if (!periodsByDay.has(slot.day)) periodsByDay.set(slot.day, new Set());
      periodsByDay.get(slot.day).add(`${slot.startTime}-${slot.endTime}`);
    }
    if ([...periodsByDay.values()].some((periods) => periods.size > 5)) throw new Error(`A template for ${template.major} semester ${template.semester} exceeds five periods in a day`);
  }
  const mariam = fixtureUsers.find((user) => user.studentId === '61-2101');
  const [preferenceCount, noticeCount, walletRows, assignmentCount, rosterCount] = await Promise.all([
    SchedulingPreference.countDocuments({ student: mariam._id }),
    Notification.countDocuments({ user: mariam._id }),
    WalletTransaction.find({ user: mariam._id, relatedId: { $in: ['fixture-refund-001', 'fixture-request-001'] } }).sort({ createdAt: -1, _id: -1 }).lean(),
    AdvisorAssignment.countDocuments({ _id: { $in: ['6ac122b7d74b0a6c480ccda9', '6ac122b7d74b0a6c480ccdb0'].map((id) => new mongoose.Types.ObjectId(id)) } }),
    AdvisorRosterEvent.countDocuments({ _id: { $in: ['6ac122b7d74b0a6c480ccdb1', '6ac122b7d74b0a6c480ccdb2'].map((id) => new mongoose.Types.ObjectId(id)) } })
  ]);
  if (preferenceCount < 2 || noticeCount < 2 || walletRows.length < 2 || walletRows[0].balanceAfter !== 375 || assignmentCount < 2 || rosterCount < 2) {
    throw new Error('One or more student self-service or advisor audit fixtures are missing or inconsistent');
  }
  return { users: fixtureUsers.length, advisingStudents: students.filter((user) => user.role === 'advisingStudent').length, normalStudents: students.filter((user) => user.role === 'normalStudent').length, electives: electiveCount, templates: templates.length, terms: terms.size };
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing from server/.env');
  await mongoose.connect(process.env.MONGO_URI);
  if (process.argv.includes('--required-schedules-only')) {
    const seededCourses = await seedCoursesAndCurriculum({ requiredOnly: true });
    const testTermSpecs = termSpecs.filter((spec) => spec.name !== 'Winter 2026');
    const terms = await seedTerms(testTermSpecs, true);
    const { templates } = await seedOfferingsAndTemplates(terms, { requiredOnly: true });
    console.log(`Required curriculum baseline upserted: ${seededCourses} courses and ${templates.size} complete templates across ${terms.size} current/future test terms. Existing users and student schedules were left untouched.`);
    return;
  }
  if (process.argv.includes('--requirements-only')) {
    await seedRequirementEvaluationData();
    console.log('Requirements 24/60/62/63/108 evaluation fixtures upserted using the standard student, course, term, and offering patterns.');
    return;
  }
  await seedUsersAndCurriculum();
  const terms = await seedTerms();
  const { templates, winter } = await seedOfferingsAndTemplates(terms);
  await seedSchedules(templates, winter);
  await seedProfilesAndAudit(terms, winter);
  await seedBachelorProjectEligibilityFixture(terms.get('Winter 2027'));
  await seedRequirementEvaluationData(terms);
  const requirementCoverage = await seedRequirementCoverageFixtures(terms, winter);
  const verified = await verifyFixtures(terms);
  const counts = await Promise.all([User.countDocuments(), Course.countDocuments(), CurriculumRequirement.countDocuments(), AcademicTerm.countDocuments(), CourseOffering.countDocuments(), StandardScheduleTemplate.countDocuments(), StudentSchedule.countDocuments()]);
  console.log(`Full test fixtures upserted and verified: ${JSON.stringify(verified)}. Requirement coverage fixtures: ${JSON.stringify(requirementCoverage)}. Database totals: users=${counts[0]}, courses=${counts[1]}, requirements=${counts[2]}, terms=${counts[3]}, offerings=${counts[4]}, templates=${counts[5]}, schedules=${counts[6]}.`);
}

main().catch((error) => {
  console.error('Full fixture seeding failed:', error.message);
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect();
});
