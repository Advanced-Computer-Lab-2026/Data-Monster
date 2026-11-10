const nodemailer = require('nodemailer');

let cachedTransport;

// Env is read lazily because dotenv.config() runs after the modules are required.
const getTransport = () => {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) throw new Error('SMTP_HOST is not configured');

  const port = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be an integer between 1 and 65535');
  }

  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (Boolean(user) !== Boolean(pass)) {
    throw new Error('SMTP_USER and SMTP_PASS must both be configured when SMTP authentication is used');
  }
  if (!process.env.MAIL_FROM?.trim() && !user) {
    throw new Error('MAIL_FROM is required when SMTP_USER is not configured');
  }

  if (!cachedTransport) {
    cachedTransport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      ...(user ? { auth: { user, pass } } : {})
    });
  }
  return cachedTransport;
};

// Never throws: 'sent' means the SMTP server accepted the message. Email content
// is never written to the server log.
exports.sendMail = async ({ to, subject, text }) => {
  try {
    if (typeof to !== 'string' || !to.trim()) throw new Error('A recipient email address is required');
    if (typeof subject !== 'string' || !subject.trim()) throw new Error('An email subject is required');
    if (typeof text !== 'string' || !text.trim()) throw new Error('Email text is required');

    const transport = getTransport();
    const info = await transport.sendMail({
      from: process.env.MAIL_FROM?.trim() || process.env.SMTP_USER.trim(),
      to: to.trim(),
      subject,
      text
    });
    if (!info.accepted?.length) throw new Error('SMTP server did not accept the recipient');
    return 'sent';
  } catch (error) {
    console.error('Unable to send email:', error.message);
    return 'failed';
  }
};

exports.sendAdvisorAddedEmail = (advisor, coordinator) => exports.sendMail({
  to: advisor.email,
  subject: 'You have been added to the GUC advising system',
  text: `Dear ${advisor.fullName},\n\nYou have been added to the GUC advising system by ${coordinator.fullName}. You can now be assigned advising students and sign in to use the advising features.\n\nGUC Advising`
});

exports.sendAdvisorRemovedEmail = (advisor, coordinator) => exports.sendMail({
  to: advisor.email,
  subject: 'You have been removed from the GUC advising system',
  text: `Dear ${advisor.fullName},\n\nYou have been removed from the GUC advising system by ${coordinator.fullName}. Any advising students assigned to you have been returned to the Coordinator for reassignment. Your previous actions remain in the schedule activity history.\n\nGUC Advising`
});

exports.sendPasswordResetOtp = (user, email, otp) => exports.sendMail({
  to: email,
  subject: 'Your GUC account password reset code',
  text: `Dear ${user.fullName},\n\nYour one-time password reset code is: ${otp}\n\nIt expires in 10 minutes and can be used once. If you did not request this code, you can ignore this email.\n\nGUC Portal`
});
