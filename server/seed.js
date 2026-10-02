const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');

dotenv.config();

const seedUsers = [
  {
    email: 'student@student.guc.edu.eg',
    password: 'password123',
    isActive: true
  },
  {
    email: 'advisor@guc.edu.eg',
    password: 'password123',
    isActive: true
  },
  {
    email: 'admin@guc.edu.eg',
    password: 'password123',
    isActive: true
  },
  {
    email: 'inactive@student.guc.edu.eg',
    password: 'password123',
    isActive: false
  }
];

const seedDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB for seeding...');
    
    // Clear existing users to avoid duplicates
    await User.deleteMany({});
    
    await User.insertMany(seedUsers);
    console.log('Database seeded successfully with test accounts!');
    
    process.exit(0);
  } catch (err) {
    console.error('Seeding error:', err);
    process.exit(1);
  }
};

seedDB();
