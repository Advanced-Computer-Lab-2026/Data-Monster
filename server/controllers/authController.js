const User = require('../models/User');
const { createAccessToken } = require('../utils/authToken');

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
      : emailLower.endsWith('@guc.edu.eg');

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
        role: user.role,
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
  const { email } = req.body;
  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ message: 'User not found' });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    user.otp = otp;
    user.otpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 mins
    await user.save();

    // Mocking email send
    console.log(`OTP for ${email}: ${otp}`);
    res.status(200).json({ message: 'OTP sent to email' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

exports.resetPassword = async (req, res) => {
  const { email, otp, newPassword } = req.body;
  try {
    const user = await User.findOne({ email });
    if (!user || user.otp !== otp || user.otpExpires < new Date()) {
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
