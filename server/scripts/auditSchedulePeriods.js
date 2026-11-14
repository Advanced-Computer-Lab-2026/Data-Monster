const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config();
if (!process.env.MONGO_URI) dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const StudentSchedule = require('../models/StudentSchedule');
const StandardScheduleTemplate = require('../models/StandardScheduleTemplate');
const CourseOffering = require('../models/CourseOffering');
const { MAX_PERIODS_PER_DAY, getDailyPeriodCounts } = require('../utils/schedulePeriods');

async function auditCollection(Model, label) {
  const records = await Model.find({}).select('_id entries').lean();
  const offeringIds = [...new Set(records.flatMap((record) => (record.entries || []).map((entry) => String(entry.offering))))];
  const offerings = offeringIds.length ? await CourseOffering.find({ _id: { $in: offeringIds } }).select('slots').lean() : [];
  const offeringsById = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const violations = [];
  for (const record of records) {
    const counts = getDailyPeriodCounts(record.entries, offeringsById);
    for (const [day, periods] of counts) {
      if (periods.size > MAX_PERIODS_PER_DAY) violations.push({ recordId: String(record._id), day, periods: periods.size });
    }
  }
  console.log(`${label}: ${records.length} checked, ${violations.length} day(s) over the ${MAX_PERIODS_PER_DAY}-period limit.`);
  violations.forEach((item) => console.log(`  ${item.recordId} · ${item.day}: ${item.periods} periods`));
  return violations;
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing. Set it in the project .env file.');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  const [schedules, templates] = await Promise.all([
    auditCollection(StudentSchedule, 'Student schedules'),
    auditCollection(StandardScheduleTemplate, 'Standard schedule templates')
  ]);
  const total = schedules.length + templates.length;
  if (total) {
    console.error('Audit found over-limit records. No database data was changed. Review and rebuild those schedules before using the 6-period rule.');
    process.exitCode = 2;
  } else {
    console.log('All existing records satisfy the 6-period-per-day rule. No migration changes were needed.');
  }
}

main().catch((error) => {
  console.error(`Schedule period audit failed: ${error.message}`);
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect().catch(() => {});
});
