const mongoose = require('mongoose');
const User = require('./models/User');
require('dotenv').config();

async function findAssignedStudents() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    const advisorEmail = 'advisor@guc.edu.eg';

    const students = await User.find({
      assignedAdvisorEmail: advisorEmail,
      role: { $in: ['normalStudent', 'advisingStudent'] }
    }).select('fullName email studentId _id').lean();

    if (students.length === 0) {
      console.log(`No students found assigned to ${advisorEmail}.`);
    } else {
      console.log(`Students assigned to ${advisorEmail}:`);
      console.log('--------------------------------------------------------------------------------');
      students.forEach((s, i) => {
        console.log(`[${i}] Name: ${s.fullName} | Email: ${s.email} | ID: ${s.studentId} | MongoID: ${s._id}`);
      });
      console.log('--------------------------------------------------------------------------------');
    }
  } catch (e) {
    console.error(e);
  } finally {
    await mongoose.disconnect();
  }
}

findAssignedStudents();
