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
const { DAYS, PERIODS_PER_DAY, WEEKLY_PERIODS, timetablePositionMap, slotAt } = require('../utils/timetableLayout');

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

function trimScheduleEntries(records, offeringsById) {
  return records.map((record) => {
    const periodEntriesByDay = new Map();
    for (const entry of record.entries || []) {
      const offeringId = String(entry.offering?._id || entry.offering || '');
      const slotId = String(entry.slot?._id || entry.slot || '');
      const slot = offeringsById.get(offeringId)?.slots?.find((item) => String(item._id) === slotId);
      if (!slot) continue;
      if (!periodEntriesByDay.has(slot.day)) periodEntriesByDay.set(slot.day, new Map());
      const periodKey = `${slot.startTime}-${slot.endTime}`;
      const dayPeriods = periodEntriesByDay.get(slot.day);
      if (!dayPeriods.has(periodKey)) dayPeriods.set(periodKey, []);
      dayPeriods.get(periodKey).push(entry);
    }

    const removed = new Set();
    for (const periods of periodEntriesByDay.values()) {
      const orderedPeriods = [...periods.keys()].sort((left, right) => left.localeCompare(right));
      for (const periodKey of orderedPeriods.slice(PERIODS_PER_DAY)) {
        for (const entry of periods.get(periodKey)) removed.add(entry);
      }
    }
    return {
      ...record,
      entries: (record.entries || []).filter((entry) => !removed.has(entry)),
      removedEntries: (record.entries || []).filter((entry) => removed.has(entry))
    };
  });
}

function restoreUpdate(record) {
  const set = { entries: record.entries };
  const unset = {};
  for (const key of ['status', 'blockingIssues', 'reviewedBy', 'reviewedAt']) {
    if (record[key] === undefined) unset[key] = 1;
    else set[key] = record[key];
  }
  const update = { $set: set };
  if (Object.keys(unset).length) update.$unset = unset;
  return { updateOne: { filter: { _id: record._id }, update } };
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
    if (!Array.isArray(backup.offerings) || backup.offerings.some((offering) => !mongoose.isValidObjectId(offering._id) || !Array.isArray(offering.slots))
      || (backup.schedules && !Array.isArray(backup.schedules)) || (backup.templates && !Array.isArray(backup.templates))) throw new Error('The selected file is not a valid schedule-period backup.');
    await CourseOffering.bulkWrite(backup.offerings.map((offering) => ({ updateOne: { filter: { _id: offering._id }, update: { $set: { slots: offering.slots } } } })), { ordered: true });
    const backupSchedules = backup.schedules || [];
    const backupTemplates = backup.templates || [];
    if (backupSchedules.length) await StudentSchedule.bulkWrite(backupSchedules.map(restoreUpdate), { ordered: true });
    if (backupTemplates.length) await StandardScheduleTemplate.bulkWrite(backupTemplates.map(restoreUpdate), { ordered: true });
    console.log(`Restored original times for ${backup.offerings.length} offerings and entries for ${backupSchedules.length} student schedules and ${backupTemplates.length} templates from ${backupFile}.`);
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
    const courseCode = course?.code || String(offering.course);
    const types = typesByCode.get(courseCode) || [];
    const fallbackLength = Math.max(1, types.length);
    const fallbackSeed = [...String(courseCode || offering._id)].reduce((sum, character) => sum + character.charCodeAt(0), 0);
    const start = positions.get(courseCode) ?? fallbackSeed % Math.max(1, WEEKLY_PERIODS - fallbackLength + 1);
    let changed = false;
    const slots = offering.slots.map((slot) => {
      const foundTypeIndex = types.indexOf(slot.type);
      const typeIndex = foundTypeIndex < 0 ? 0 : foundTypeIndex;
      const newTime = slotAt(start + typeIndex, String(slot.groupNumber), courseCode, slot.type);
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
  const trimmedSchedules = trimScheduleEntries(schedules, simulatedOfferingsById);
  const trimmedTemplates = trimScheduleEntries(templates, simulatedOfferingsById);
  const removedScheduleEntries = trimmedSchedules.reduce((total, record) => total + record.removedEntries.length, 0);
  const removedTemplateEntries = trimmedTemplates.reduce((total, record) => total + record.removedEntries.length, 0);
  const afterScheduleIssues = overLimitRecords(trimmedSchedules, simulatedOfferingsById, 'Projected student schedules');
  const afterTemplateIssues = overLimitRecords(trimmedTemplates, simulatedOfferingsById, 'Projected standard templates');
  const changedOfferings = updatedOfferings.filter((offering) => offering._needsPeriodMigration);
  const fridayOfferingSlots = updatedOfferings.reduce((total, offering) => total + offering.slots.filter((slot) => slot.day === 'Friday').length, 0);
  const originalOfferingsById = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const changedSlots = changedOfferings.reduce((sum, offering) => sum + offering.slots.filter((slot) => {
    const original = originalOfferingsById.get(String(offering._id))?.slots.find((item) => String(item._id) === String(slot._id));
    return original && (original.day !== slot.day || original.startTime !== slot.startTime || original.endTime !== slot.endTime);
  }).length, 0);
  console.log(`Offerings whose class times would change: ${changedOfferings.length}.`);
  console.log(`Individual course-group meetings to retime: ${changedSlots} across ${new Set(changedOfferings.map((offering) => String(offering.course))).size} courses and ${new Set(changedOfferings.map((offering) => String(offering.term))).size} terms.`);
  console.log(`Friday course-offering slots remaining after redistribution: ${fridayOfferingSlots}.`);
  console.log(`Entries beyond the fifth daily period to remove: ${removedScheduleEntries} from student schedules and ${removedTemplateEntries} from standard templates.`);
  console.log('Projected meetings use the five published periods from 08:15 to 17:15 across Sunday, Monday, Tuesday, Wednesday, Thursday, and Saturday. Friday meetings are redistributed across those six days; course, section, group, and room assignments are retained.');
  console.log(`Records over the limit before: ${beforeScheduleIssues.length} student day(s), ${beforeTemplateIssues.length} template day(s).`);
  console.log(`Records over the limit after: ${afterScheduleIssues.length} student day(s), ${afterTemplateIssues.length} template day(s).`);

  if (afterScheduleIssues.length || afterTemplateIssues.length || fridayOfferingSlots) {
    console.error('The proposed timetable still has over-limit records or Friday slots after redistribution. No database changes were made.');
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
    purpose: 'Original course-offering times and schedule entries before five-period enforcement',
    offerings: changedOfferings.map((offering) => {
      const original = originalOfferingsById.get(String(offering._id));
      return { _id: original._id, slots: original.slots };
    }),
    schedules: trimmedSchedules.filter((record) => record.removedEntries.length).map((record) => {
      const original = schedules.find((item) => String(item._id) === String(record._id));
      return { _id: original._id, entries: original.entries, status: original.status, blockingIssues: original.blockingIssues, reviewedBy: original.reviewedBy, reviewedAt: original.reviewedAt };
    }),
    templates: trimmedTemplates.filter((record) => record.removedEntries.length).map((record) => {
      const original = templates.find((item) => String(item._id) === String(record._id));
      return { _id: original._id, entries: original.entries };
    })
  }, null, 2));
  if (changedOfferings.length) {
    await CourseOffering.bulkWrite(changedOfferings.map((offering) => ({
      updateOne: { filter: { _id: offering._id }, update: { $set: { slots: offering.slots } } }
    })), { ordered: true });
  }
  const scheduleWrites = trimmedSchedules.filter((record) => record.removedEntries.length).map((record) => ({
    updateOne: {
      filter: { _id: record._id },
      update: {
        $set: {
          entries: record.entries,
          status: 'draft',
          blockingIssues: [...new Set([...(record.blockingIssues || []), 'A class beyond the fifth daily period was removed. Review and complete this schedule.'])]
        },
        $unset: { reviewedBy: 1, reviewedAt: 1 }
      }
    }
  }));
  const templateWrites = trimmedTemplates.filter((record) => record.removedEntries.length).map((record) => ({
    updateOne: { filter: { _id: record._id }, update: { $set: { entries: record.entries } } }
  }));
  if (scheduleWrites.length) await StudentSchedule.bulkWrite(scheduleWrites, { ordered: true });
  if (templateWrites.length) await StandardScheduleTemplate.bulkWrite(templateWrites, { ordered: true });
  const persistedOfferings = await CourseOffering.find({}).select('slots').lean();
  const persistedById = new Map(persistedOfferings.map((offering) => [String(offering._id), offering]));
  const finalSchedules = await StudentSchedule.find({}).select('_id entries').lean();
  const finalTemplates = await StandardScheduleTemplate.find({}).select('_id entries').lean();
  const finalScheduleIssues = overLimitRecords(finalSchedules, persistedById, 'Verified student schedules');
  const finalTemplateIssues = overLimitRecords(finalTemplates, persistedById, 'Verified standard templates');
  if (finalScheduleIssues.length || finalTemplateIssues.length) throw new Error('Post-migration verification found remaining over-limit records. Restore the saved offering slots backup and review those records.');
  console.log(`Applied and verified five-period enforcement: retimed ${changedOfferings.length} offerings, removed ${removedScheduleEntries} student schedule entries and ${removedTemplateEntries} template entries. Backup: ${backupFile}.`);
}

main().catch((error) => {
  console.error(`Schedule period migration failed: ${error.message}`);
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect().catch(() => {});
});
