const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Course = require('./models/Course');
const CurriculumRequirement = require('./models/CurriculumRequirement');
const { courses, requirements } = require('./data/curriculum');

dotenv.config();

const seedCurriculum = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is missing from server/.env');
  }

  await mongoose.connect(process.env.MONGO_URI);

  const coursesWithCurriculum = courses.map((item) => {
    const placements = requirements.filter((requirement) => requirement.courseCode === item.code);
    const majors = [...new Set(placements.map((requirement) => requirement.major).filter((major) => major !== 'ALL'))];
    return {
      ...item,
      faculty: 'MET',
      major: majors.length ? majors.join(' / ') : 'MET',
      ...(placements.length ? { recommendedSemester: Math.min(...placements.map((requirement) => requirement.semester)) } : {}),
      offeringSeasons: item.offeringSeasons || [],
      category: placements.some((requirement) => requirement.kind === 'elective') ? 'elective' : item.category
    };
  });

  await Course.bulkWrite(
    coursesWithCurriculum.map((item) => ({
      updateOne: { filter: { code: item.code }, update: { $set: item }, upsert: true }
    }))
  );

  await CurriculumRequirement.bulkWrite(
    requirements.map((item) => ({
      updateOne: { filter: { key: item.key }, update: { $set: item }, upsert: true }
    }))
  );

  console.log(`Seeded ${coursesWithCurriculum.length} catalogue courses and ${requirements.length} curriculum requirements.`);
  await mongoose.disconnect();
};

seedCurriculum().catch(async (error) => {
  console.error('Curriculum seed failed:', error.message);
  await mongoose.disconnect();
  process.exit(1);
});
