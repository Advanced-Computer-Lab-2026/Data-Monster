const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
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
  otp: { 
    type: String 
  },
  otpExpires: { 
    type: Date 
  }
});

module.exports = mongoose.model('User', UserSchema);
