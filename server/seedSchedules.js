const mongoose = require('mongoose');
const dotenv = require('dotenv');
const AcademicTerm = require('./models/AcademicTerm');
const Course = require('./models/Course');
const CourseOffering = require('./models/CourseOffering');
const StandardScheduleTemplate = require('./models/StandardScheduleTemplate');
const StudentSchedule = require('./models/StudentSchedule');
const User = require('./models/User');

dotenv.config();

const TERM_ID = '6ac122b7d74b0a6c480ccda1';
const STUDENT_EMAIL = 'student@student.guc.edu.eg';
const CURRENT_GROUP = '5th Semester - Group 1';
const SWAP_GROUP = '5th Semester - Group 2';

const alternateSlots = {
  'MATH 501': [
    { type: 'lecture', groupNumber: '2', day: 'Thursday', startTime: '08:00', endTime: '09:00', room: 'SWAP-M501-L' },
    { type: 'tutorial', groupNumber: '2', day: 'Thursday', startTime: '09:00', endTime: '10:00', room: 'SWAP-M501-T' }
  ],
  'DMET 501': [
    { type: 'lecture', groupNumber: '2', day: 'Thursday', startTime: '10:00', endTime: '11:00', room: 'SWAP-D501-L' },
    { type: 'tutorial', groupNumber: '2', day: 'Thursday', startTime: '11:00', endTime: '12:00', room: 'SWAP-D501-T' }
  ],
  'CSEN 501': [
    { type: 'lecture', groupNumber: '2', day: 'Friday', startTime: '08:00', endTime: '09:00', room: 'SWAP-C501-L' },
    { type: 'tutorial', groupNumber: '2', day: 'Friday', startTime: '09:00', endTime: '10:00', room: 'SWAP-C501-T' },
    { type: 'lab', groupNumber: '2', day: 'Friday', startTime: '10:00', endTime: '11:00', room: 'SWAP-C501-LAB' }
  ],
  'CSEN 503': [
    { type: 'lecture', groupNumber: '2', day: 'Friday', startTime: '11:00', endTime: '12:00', room: 'SWAP-C503-L' },
    { type: 'tutorial', groupNumber: '2', day: 'Saturday', startTime: '08:00', endTime: '09:00', room: 'SWAP-C503-T' }
  ],
  'CSEN 605': [
    { type: 'lecture', groupNumber: '2', day: 'Saturday', startTime: '09:00', endTime: '10:00', room: 'SWAP-C605-L' },
    { type: 'tutorial', groupNumber: '2', day: 'Saturday', startTime: '10:00', endTime: '11:00', room: 'SWAP-C605-T' }
  ],
  'CSEN 502': [
    { type: 'lecture', groupNumber: '2', day: 'Saturday', startTime: '11:00', endTime: '12:00', room: 'SWAP-C502-L' },
    { type: 'tutorial', groupNumber: '2', day: 'Sunday', startTime: '08:00', endTime: '09:00', room: 'SWAP-C502-T' }
  ]
};

async function seedSchedules() {
  await mongoose.connect(process.env.MONGO_URI);
  const term = await AcademicTerm.findById(TERM_ID);
  if (!term) throw new Error(`Academic term ${TERM_ID} was not found`);

  const currentTemplate = await StandardScheduleTemplate.findOne({
    major: 'CS', semester: 5, studyGroup: CURRENT_GROUP, term: term._id
  }).lean();
  if (!currentTemplate) throw new Error(`The current ${CURRENT_GROUP} template was not found`);

  const courses = await Course.find({ code: { $in: Object.keys(alternateSlots) } }).select('_id code').lean();
  const courseById = new Map(courses.map((course) => [String(course._id), course]));
  const groupTwoSlotIds = new Map();

  for (const [code, slots] of Object.entries(alternateSlots)) {
    const course = courses.find((item) => item.code === code);
    if (!course) throw new Error(`Course ${code} was not found`);
    const offering = await CourseOffering.findOne({ course: course._id, term: term._id, published: true });
    if (!offering) throw new Error(`Published offering for ${code} was not found`);

    const ids = new Map();
    for (const specification of slots) {
      let slot = offering.slots.find((item) => item.type === specification.type && item.groupNumber === '2');
      if (!slot) {
        offering.slots.push({ ...specification, maximumCapacity: 30, assignedStudentCount: 0 });
        slot = offering.slots[offering.slots.length - 1];
      } else if (slot.assignedStudentCount === 0) {
        Object.assign(slot, specification);
      }
      ids.set(specification.type, slot._id);
    }
    await offering.save();
    groupTwoSlotIds.set(code, { offering: offering._id, slots: ids });
  }

  const sourceOfferingIds = [...new Set(currentTemplate.entries.map((entry) => String(entry.offering)))];
  const sourceOfferings = await CourseOffering.find({ _id: { $in: sourceOfferingIds } }).lean();
  const sourceOfferingById = new Map(sourceOfferings.map((offering) => [String(offering._id), offering]));

  const groupTwoEntries = currentTemplate.entries.map((entry) => {
    const code = courseById.get(String(entry.course))?.code;
    const alternate = groupTwoSlotIds.get(code);
    if (!alternate) throw new Error(`No alternate slots configured for ${code}`);
    const sourceOffering = sourceOfferingById.get(String(entry.offering));
    const sourceSlot = sourceOffering?.slots.find((item) => String(item._id) === String(entry.slot));
    const slot = alternate.slots.get(sourceSlot?.type);
    if (!slot) throw new Error(`No alternate ${sourceSlot?.type} slot configured for ${code}`);
    return { course: entry.course, offering: alternate.offering, slot };
  });

  await StandardScheduleTemplate.findOneAndUpdate(
    { major: 'CS', semester: 5, studyGroup: SWAP_GROUP, term: term._id },
    { $set: { entries: groupTwoEntries } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const student = await User.findOne({ email: STUDENT_EMAIL, role: 'normalStudent' });
  if (!student) throw new Error(`Normal student ${STUDENT_EMAIL} was not found`);
  const schedules = await StudentSchedule.find({ student: student._id, term: term._id, scheduleType: 'standard', status: 'processed' }).sort({ updatedAt: -1 });
  if (schedules.length > 1) await StudentSchedule.deleteMany({ _id: { $in: schedules.slice(1).map((schedule) => schedule._id) } });

  const swapPartner = await User.findOne({ email: 'mazen.adel@student.guc.edu.eg', role: 'normalStudent' });
  if (swapPartner) {
    swapPartner.studyGroup = SWAP_GROUP;
    await swapPartner.save();
    await StudentSchedule.findOneAndUpdate(
      { student: swapPartner._id, term: term._id, scheduleType: 'standard' },
      { $set: { status: 'processed', entries: groupTwoEntries, blockingIssues: [], reviewedBy: 'nour.elmasry@guc.edu.eg', reviewedAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  console.log(`Seeded alternate ${SWAP_GROUP}, kept ${Math.min(schedules.length, 1)} processed schedule for ${student.studentId}, and prepared the swap partner.`);
}

seedSchedules()
  .catch((error) => {
    console.error('Schedule seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
