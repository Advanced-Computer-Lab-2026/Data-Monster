const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');
const users = require('./data/users');

dotenv.config();

const seedDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    await User.bulkWrite(
      users.map((user) => ({
        updateOne: { filter: { email: user.email }, update: { $set: user }, upsert: true }
      }))
    );
    console.log(`Seeded ${users.length} role-aware test accounts.`);
    
    process.exit(0);
  } catch (err) {
    console.error('Seeding error:', err);
    process.exit(1);
  }
};

seedDB();
