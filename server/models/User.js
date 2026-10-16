const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: true,
    trim: true
  },
  email: { 
    type: String, 
    required: true, 
    unique: true, 
    trim: true, 
    lowercase: true 
  },
  password: { 
    type: String, 
    required: true 
  },
  isActive: { 
    type: Boolean, 
    default: true 
  },
  role: {
    type: String,
    enum: ['normalStudent', 'advisingStudent', 'advisor', 'coordinator', 'administrator'],
    required: true
  },
  studentId: {
    type: String,
    unique: true,
    sparse: true,
    trim: true
  },
  studentType: {
    type: String,
    enum: ['normal', 'advising']
  },
  faculty: {
    type: String,
    enum: ['MET']
  },
  major: {
    type: String,
    enum: ['CS', 'DMET']
  },
  currentSemester: {
    type: Number,
    min: 1,
    max: 10
  },
  studyGroup: {
    type: String,
    trim: true
  },
  gpa: {
    type: Number,
    min: 0,
    max: 4
  },
  academicStanding: {
    type: String,
    enum: ['Good Academic Standing', 'Probation']
  },
  academicStandingHistory: [{
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    standing: { type: String, enum: ['Good Academic Standing', 'Probation'], required: true },
    warningSentAt: Date
  }],
  assignedAdvisorEmail: {
    type: String,
    trim: true,
    lowercase: true
  },
  isInAdvisingSystem: {
  type: Boolean,
  default: false
},
  inAdvisingSystem: {
    type: Boolean,
    default: true
  },
  advisingSystemChangedAt: {
    type: Date
  },
  workflowStatus: {
    type: String,
    trim: true
  },
  advisingReason: { type: String, trim: true },
  scheduleStatus: { type: String, trim: true },
  pendingRequestType: { type: String, trim: true },
  blockingStep: {
    type: String,
    trim: true
  },
  transcript: [
    {
      courseCode: { type: String, required: true, uppercase: true },
      grade: { type: String },
      semesterTaken: { type: Number },
      academicYear: { type: String, trim: true, match: /^\d{4}\/\d{4}$/ },
      season: { type: String, enum: ['Winter', 'Spring', 'Summer'] },
      attempt: { type: String, enum: ['regular', 'firstMakeup', 'secondMakeup'], default: 'regular' },
      status: { type: String, enum: ['completed', 'current', 'unattended'], default: 'completed' },
      completionDate: { type: Date }
    }
  ],
  otp: {
    type: String
  },
  otpExpires: { 
    type: Date 
  },
  googleCalendar: {
    refreshToken: { type: String, select: false },
    connectedAt: Date
  }
}, { timestamps: true });

module.exports = mongoose.model('User', UserSchema);
