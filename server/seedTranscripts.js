// Adds sample transcript rows (with academic year, season and makeup attempts) to the
// seeded advising students so Req 55/56 can be tested.  Run: npm run seed:transcripts
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');

dotenv.config();

const row = (courseCode, grade, academicYear, season, attempt = 'regular') => ({
  courseCode, grade, academicYear, season, attempt, status: 'completed', semesterTaken: 1
});

const sample = [
  row('CSEN 102', '1.3', '2023/2024', 'Winter'),
  row('MATH 103', '4.0', '2023/2024', 'Winter'),
  row('MATH 103', '2.7', '2023/2024', 'Winter', 'firstMakeup'),
  row('PHYS 101', '1.7', '2023/2024', 'Winter'),
  row('CSEN 202', '1.0', '2023/2024', 'Spring'),
  row('MATH 203', '3.3', '2023/2024', 'Spring'),
  row('CHEMT 102', '2.0', '2023/2024', 'Summer'),
  row('CSEN 301', '1.7', '2024/2025', 'Winter'),
  row('MATH 301', '5.0', '2024/2025', 'Winter'),
  row('MATH 301', '4.0', '2024/2025', 'Winter', 'firstMakeup'),
  row('MATH 301', '3.0', '2024/2025', 'Winter', 'secondMakeup'),
  row('ELCT 201', '2.3', '2024/2025', 'Spring')
];

(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    const result = await User.updateMany({ role: 'advisingStudent' }, { $set: { transcript: sample } });
    console.log(`Added sample transcripts to ${result.modifiedCount} advising students.`);
    process.exit(0);
  } catch (error) {
    console.error('Transcript seeding error:', error);
    process.exit(1);
  }
})();