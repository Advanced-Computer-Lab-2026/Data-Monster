const Course = require('../models/Course');
const { parseCourseCsv } = require('../utils/courseCsv');

exports.importCourses = async (req, res) => {
  try {
    if (typeof req.body !== 'string' || !req.body.trim()) return res.status(400).json({ message: 'Upload a non-empty CSV file.' });
    let result;
    try { result = parseCourseCsv(req.body); }
    catch (error) { return res.status(400).json({ message: error.message, errors: [] }); }
    if (result.errors.length) {
      return res.status(400).json({ message: 'No courses were imported. Correct the listed rows and upload the CSV again.', errors: result.errors });
    }
    const operations = result.courses.map((course) => ({
      updateOne: { filter: { code: course.code }, update: { $set: course }, upsert: true }
    }));
    const outcome = await Course.bulkWrite(operations, { ordered: true });
    res.json({
      message: 'Course CSV imported successfully.',
      imported: outcome.upsertedCount + outcome.matchedCount,
      created: outcome.upsertedCount,
      updated: outcome.matchedCount
    });
  } catch (error) {
    console.error('Unable to import course CSV:', error.message);
    res.status(500).json({ message: 'Unable to import the course CSV. No changes were confirmed.' });
  }
};
