const nodemailer = require('nodemailer');

let cachedTransport;

// SMTP is configured through SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / MAIL_FROM.
// Without SMTP_HOST the message is printed to the server terminal instead (the same
// development behaviour the password-reset OTP uses). Env is read lazily because
// dotenv.config() runs after the modules are required.
const getTransport = () => {
  if (!process.env.SMTP_HOST) return null;
  if (!cachedTransport) {
    const port = Number(process.env.SMTP_PORT) || 587;
    cachedTransport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } } : {})
    });
  }
  return cachedTransport;
};

// Never throws: returns 'sent', 'logged' (console fallback) or 'failed'.
exports.sendMail = async ({ to, subject, text }) => {
  const transport = getTransport();
  if (!transport) {
    console.log(`[DEV EMAIL] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return 'logged';
  }
  try {
    await transport.sendMail({ from: process.env.MAIL_FROM || 'GUC Advising <no-reply@guc.edu.eg>', to, subject, text });
    return 'sent';
  } catch (error) {
    console.error(`Unable to send email to ${to}:`, error.message);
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
