require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const FaqItem = require('../models/FaqItem');

const replacements = [
  {
    oldQuestion: /^uhvhub/i,
    question: 'How can I check my assigned tutorial and lab groups?',
    answer: 'Open My Schedule from the navigation. Your published tutorial and lab group details appear with your weekly timetable.',
  },
  {
    oldQuestion: 'Where can I see my schedule?',
    question: 'What should I do if a course is missing from my schedule?',
    answer: 'Check that the course is part of the active term. If it should be scheduled, contact your coordinator through Service Requests and include the course code.',
  },
];

async function main() {
  await connectDB();
  for (const replacement of replacements) {
    const result = await FaqItem.updateMany(
      { kind: 'question', question: replacement.oldQuestion, status: 'answered' },
      { $set: { question: replacement.question, answer: replacement.answer, audience: 'all' } },
    );
    console.log(`Updated ${result.modifiedCount} FAQ item(s): ${String(replacement.oldQuestion)} → ${replacement.question}`);
  }
}

main().catch((error) => { console.error('FAQ question replacement failed:', error.message); process.exitCode = 1; }).finally(async () => { await mongoose.disconnect().catch(() => {}); });
