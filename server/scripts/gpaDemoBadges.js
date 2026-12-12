// TEST HELPER ONLY (not part of the feature). Gives three of Dr. Salma Hassan's advising
// students transcripts that show each GPA badge, so the badges can be checked by hand.
//
//   node scripts/gpaDemoBadges.js         saves their current transcripts, then sets demo grades
//   node scripts/gpaDemoBadges.js --undo  puts the saved transcripts back
//
// Run it from the server folder. It touches only these three students' transcripts.
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('../models/User');

dotenv.config();
const BACKUP = path.join(__dirname, '.gpaDemoBackup.json');
const row = (courseCode, grade, season) => ({ courseCode, grade, academicYear: '2024/2025', season, attempt: 'regular', status: 'completed', semesterTaken: 1 });
const demo = {
  // Probation warning: about 4.15
  '61-2407': [row('CSEN 102', 'F', 'Winter'), row('MATH 103', '4.0', 'Winter'), row('PHYS 101', '3.7', 'Winter'), row('CSEN 202', 'F', 'Spring'), row('MATH 203', '3.3', 'Spring')],
  // At risk: about 3.64
  '61-2411': [row('CSEN 102', '3.7', 'Winter'), row('MATH 103', '3.7', 'Winter'), row('PHYS 101', '3.3', 'Winter'), row('CSEN 202', '3.7', 'Spring'), row('MATH 203', '3.7', 'Spring')],
  // On track for honors: about 0.77
  '61-2106': [row('CSEN 102', '0.7', 'Winter'), row('MATH 103', '1.0', 'Winter'), row('PHYS 101', '0.7', 'Winter'), row('CSEN 202', '0.7', 'Spring'), row('MATH 203', '0.7', 'Spring')]
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI_STANDARD || process.env.MONGO_URI);
  if (process.argv.includes('--undo')) {
    if (!fs.existsSync(BACKUP)) throw new Error('No backup found: nothing to undo');
    const saved = JSON.parse(fs.readFileSync(BACKUP, 'utf8'));
    for (const [studentId, transcript] of Object.entries(saved)) await User.updateOne({ studentId }, { $set: { transcript } });
    fs.unlinkSync(BACKUP);
    console.log('Restored the original transcripts for', Object.keys(saved).join(', '));
  } else {
    if (!fs.existsSync(BACKUP)) {
      const saved = {};
      for (const studentId of Object.keys(demo)) saved[studentId] = (await User.findOne({ studentId }).lean())?.transcript || [];
      fs.writeFileSync(BACKUP, JSON.stringify(saved, null, 2));
    }
    for (const [studentId, transcript] of Object.entries(demo)) {
      const result = await User.updateOne({ studentId }, { $set: { transcript } });
      console.log(studentId, result.matchedCount ? 'updated' : 'NOT FOUND');
    }
    console.log('Demo grades set. Run with --undo to restore.');
  }
  await mongoose.disconnect();
})().catch(async (error) => { console.error(error.message); await mongoose.disconnect(); process.exit(1); });