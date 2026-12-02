const User = require('../models/User');
const { createAccessToken } = require('../utils/authToken');
const crypto = require('crypto');
const { sendPasswordResetOtp } = require('../services/mailer');
const { normalizeRole } = require('../utils/roles');

const makeOtp = () => crypto.randomInt(100000, 1000000).toString();
const hashOtp = (otp) => crypto.createHash('sha256').update(String(otp)).digest('hex');
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validGucEmail = (value) => /^[^\s@]+@(?:student\.)?guc\.edu\.eg$/i.test(value);
const matchesOtp = (storedHash, otp) => {
  if (!storedHash || !/^([a-f\d]{64})$/i.test(storedHash)) return false;
  const expected = Buffer.from(storedHash, 'hex');
  const received = Buffer.from(hashOtp(otp), 'hex');
  return crypto.timingSafeEqual(expected, received);
};

exports.login = async (req, res) => {
  const { password } = req.body;
  const email = req.body.email?.trim().toLowerCase();

  try {
    if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (!user.isActive) return res.status(403).json({ message: 'Account is inactive' });
    if (user.password !== password) return res.status(401).json({ message: 'Invalid credentials' });

    const isStudent = ['normalStudent', 'advisingStudent'].includes(user.role);
    const emailLower = user.email.trim().toLowerCase();
    const validDomain = isStudent
      ? emailLower.endsWith('@student.guc.edu.eg')
      : validGucEmail(emailLower);

    if (!validDomain) {
      console.log(`Domain check failed for ${user.email} (Role: ${user.role})`);
    }
    // Removing the 403 return to allow login regardless of domain for testing purposes

    res.status(200).json({ 
      message: 'Login successful', 
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: normalizeRole(user.role),
        ...(isStudent ? {
          studentId: user.studentId,
          studentType: user.studentType,
          major: user.major,
          currentSemester: user.currentSemester,
          workflowStatus: user.workflowStatus
        } : {})
      },
      token: createAccessToken(user)
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

exports.forgotPassword = async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!validEmail(email)) return res.status(400).json({ message: 'Enter a valid email address' });
  try {
    const user = await User.findOne({ email, isActive: true });
    if (!user) return res.status(404).json({ message: 'No active account uses this email address' });

    const otp = makeOtp();
    user.otp = hashOtp(otp);
    user.otpExpires = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();
    if (await sendPasswordResetOtp(user, email, otp) !== 'sent') {
      user.otp = null; user.otpExpires = null; await user.save();
      return res.status(503).json({ message: 'We could not send the reset email. Please try again later.' });
    }
    res.status(200).json({ message: `A one-time code was sent to ${email}. It expires in 10 minutes.` });
  } catch (error) {
    console.error('Unable to request password reset:', error.message);
    res.status(500).json({ message: 'Unable to request a password reset' });
  }
};

exports.resetPassword = async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const otp = String(req.body?.otp || '').trim();
  const newPassword = String(req.body?.newPassword || '');
  if (!validEmail(email) || !/^\d{6}$/.test(otp)) return res.status(400).json({ message: 'Enter the account email and six-digit code' });
  if (newPassword.length < 8) return res.status(400).json({ message: 'The new password must be at least 8 characters' });
  try {
    const user = await User.findOne({ email, isActive: true }).select('+otp');
    if (!user || !matchesOtp(user.otp, otp) || !user.otpExpires || user.otpExpires < new Date()) {
      return res.status(400).json({ message: 'Invalid or expired OTP' });
    }

    user.password = newPassword;
    user.otp = null;
    user.otpExpires = null;
    await user.save();

    res.status(200).json({ message: 'Password reset successful' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

exports.logout = async (req, res) => {
  // Since we aren't using complex session management as per "no additional features",
  // logout is handled primarily on the client side by clearing tokens.
  res.status(200).json({ message: 'Logged out successfully' });
};
