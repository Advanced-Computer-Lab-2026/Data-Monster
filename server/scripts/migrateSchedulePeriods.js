const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config();
if (!process.env.MONGO_URI) dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const StandardScheduleTemplate = require('../models/StandardScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const { getDailyPeriodCounts } = require('../utils/schedulePeriods');
const { PERIODS_PER_DAY, timetablePositionMap, slotAt } = require('../utils/timetableLayout');

function overLimitRecords(records, offeringsById, label) {
  const violations = [];
  for (const record of records) {
    for (const [day, periods] of getDailyPeriodCounts(record.entries, offeringsById)) {
      if (periods.size > PERIODS_PER_DAY) violations.push({ recordId: String(record._id), day, count: periods.size });
    }
  }
  console.log(`${label}: ${records.length} checked; ${violations.length} day(s) exceed ${PERIODS_PER_DAY} periods.`);
  return violations;
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing. Set it in the project .env file.');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  const restoreIndex = process.argv.indexOf('--restore');
  if (restoreIndex >= 0) {
    const backupDirectory = path.resolve(__dirname, '../migration-backups');
    const backupFile = path.resolve(process.argv[restoreIndex + 1] || '');
    if (!backupFile.startsWith(`${backupDirectory}${path.sep}`) || !fs.existsSync(backupFile)) throw new Error('Pass a backup file inside server/migration-backups after --restore.');
    const backup = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
    if (!Array.isArray(backup.offerings) || backup.offerings.some((offering) => !mongoose.isValidObjectId(offering._id) || !Array.isArray(offering.slots))) throw new Error('The selected file is not a valid schedule-period backup.');
    await CourseOffering.bulkWrite(backup.offerings.map((offering) => ({ updateOne: { filter: { _id: offering._id }, update: { $set: { slots: offering.slots } } } })), { ordered: true });
    console.log(`Restored original times for ${backup.offerings.length} offerings from ${backupFile}.`);
    return;
  }

  const [requirements, courses, offerings, schedules, templates] = await Promise.all([
    CurriculumRequirement.find({ major: { $in: ['CS', 'DMET', 'ALL'] }, kind: 'course', courseCode: { $exists: true, $ne: '' } }).select('major semester courseCode').lean(),
    Course.find({}).select('code contactHours').lean(),
    CourseOffering.find({}).select('course term slots').lean(),
    StudentSchedule.find({}).select('_id entries').lean(),
    StandardScheduleTemplate.find({}).select('_id entries').lean()
  ]);
  const courseById = new Map(courses.map((course) => [String(course._id), course]));
  const typesByCode = new Map(courses.map((course) => {
    const types = Object.entries(course.contactHours || {}).filter(([, hours]) => hours > 0).map(([type]) => type);
    return [course.code, types.length ? types : ['lecture']];
  }));
  const batches = [];
  for (const major of ['CS', 'DMET']) for (let semester = 1; semester <= 10; semester += 1) {
    const courseCodes = [...new Set(requirements.filter((row) => row.semester === semester && ['ALL', major].includes(row.major)).map((row) => row.courseCode))];
    if (courseCodes.length) batches.push({ major, semester, courseCodes });
  }

  const positions = timetablePositionMap(batches, typesByCode);
  const updatedOfferings = offerings.map((offering) => {
    const course = courseById.get(String(offering.course));
    const start = positions.get(course?.code);
    if (start === undefined) return offering;
    const types = typesByCode.get(course.code) || [];
    let changed = false;
    const slots = offering.slots.map((slot) => {
      if (!['1', '2'].includes(String(slot.groupNumber))) return slot;
      const typeIndex = types.indexOf(slot.type);
      if (typeIndex < 0) return slot;
      const newTime = slotAt(start + typeIndex, String(slot.groupNumber), course.code, slot.type);
      if (slot.day === newTime.day && slot.startTime === newTime.startTime && slot.endTime === newTime.endTime) return slot;
      changed = true;
      return { ...slot, day: newTime.day, startTime: newTime.startTime, endTime: newTime.endTime };
    });
    return changed ? { ...offering, slots, _needsPeriodMigration: true } : offering;
  });
  const simulatedOfferingsById = new Map(updatedOfferings.map((offering) => [String(offering._id), offering]));
  const currentOfferingsById = new Map(offerings.map((offering) => [String(offering._id), offering]));

  const beforeScheduleIssues = overLimitRecords(schedules, currentOfferingsById, 'Student schedules');
  const beforeTemplateIssues = overLimitRecords(templates, currentOfferingsById, 'Standard templates');
  const afterScheduleIssues = overLimitRecords(schedules, simulatedOfferingsById, 'Projected student schedules');
  const afterTemplateIssues = overLimitRecords(templates, simulatedOfferingsById, 'Projected standard templates');
  const changedOfferings = updatedOfferings.filter((offering) => offering._needsPeriodMigration);
  const originalOfferingsById = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const changedSlots = changedOfferings.reduce((sum, offering) => sum + offering.slots.filter((slot) => {
    const original = originalOfferingsById.get(String(offering._id))?.slots.find((item) => String(item._id) === String(slot._id));
    return original && (original.day !== slot.day || original.startTime !== slot.startTime || original.endTime !== slot.endTime);
  }).length, 0);
  console.log(`Offerings whose class times would change: ${changedOfferings.length}.`);
  console.log(`Individual course-group meetings to retime: ${changedSlots} across ${new Set(changedOfferings.map((offering) => String(offering.course))).size} courses and ${new Set(changedOfferings.map((offering) => String(offering.term))).size} terms.`);
  console.log('Projected meeting times use six one-hour periods from 08:00 to 14:00, Sunday through Saturday. All course, section, group, and room assignments are retained.');
  console.log(`Records over the limit before: ${beforeScheduleIssues.length} student day(s), ${beforeTemplateIssues.length} template day(s).`);
  console.log(`Records over the limit after: ${afterScheduleIssues.length} student day(s), ${afterTemplateIssues.length} template day(s).`);

  if (afterScheduleIssues.length || afterTemplateIssues.length) {
    console.error('The proposed timetable still has over-limit records. No database changes were made.');
    process.exitCode = 2;
    return;
  }

  if (!process.argv.includes('--apply')) {
    console.log('Preview only: no database data was changed. Review the proposed class-time adjustments, then run with --apply to update offering times.');
    return;
  }

  const backupDirectory = path.resolve(__dirname, '../migration-backups');
  fs.mkdirSync(backupDirectory, { recursive: true });
  const backupFile = path.join(backupDirectory, `schedule-periods-before-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(backupFile, JSON.stringify({
    createdAt: new Date().toISOString(),
    purpose: 'Original course-offering slots before six-period-per-day timetable migration',
    offerings: changedOfferings.map((offering) => {
      const original = originalOfferingsById.get(String(offering._id));
      return { _id: original._id, slots: original.slots };
    })
  }, null, 2));
  if (changedOfferings.length) {
    await CourseOffering.bulkWrite(changedOfferings.map((offering) => ({
      updateOne: { filter: { _id: offering._id }, update: { $set: { slots: offering.slots } } }
    })), { ordered: true });
  }
  const persistedOfferings = await CourseOffering.find({}).select('slots').lean();
  const persistedById = new Map(persistedOfferings.map((offering) => [String(offering._id), offering]));
  const finalSchedules = await StudentSchedule.find({}).select('_id entries').lean();
  const finalTemplates = await StandardScheduleTemplate.find({}).select('_id entries').lean();
  const finalScheduleIssues = overLimitRecords(finalSchedules, persistedById, 'Verified student schedules');
  const finalTemplateIssues = overLimitRecords(finalTemplates, persistedById, 'Verified standard templates');
  if (finalScheduleIssues.length || finalTemplateIssues.length) throw new Error('Post-migration verification found remaining over-limit records. Restore the saved offering slots backup and review those records.');
  console.log(`Applied and verified the period migration for ${changedOfferings.length} offerings. Original offering slots are backed up at ${backupFile}.`);
}

main().catch((error) => {
  console.error(`Schedule period migration failed: ${error.message}`);
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect().catch(() => {});
});
