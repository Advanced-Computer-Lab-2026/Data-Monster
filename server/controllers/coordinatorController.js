const User = require('../models/User');

const normalizeAdvisorEmail = (value) =>
  String(value || '').trim().toLowerCase();

const isGucStaffEmail = (email) =>
  /^[^\s@]+@guc\.edu\.eg$/.test(email);

const findAdvisorByEmail = async (email) =>
  User.findOne({
    email,
    role: 'advisor',
    isActive: true
  }).select('fullName email isInAdvisingSystem');

exports.lookupAdvisor = async (req, res) => {
  const email = normalizeAdvisorEmail(req.query.email);

  if (!isGucStaffEmail(email)) {
    return res.status(400).json({
      message: 'Enter a valid advisor email ending in @guc.edu.eg'
    });
  }

  try {
    const advisor = await findAdvisorByEmail(email);

    if (!advisor) {
      return res.status(404).json({
        message: 'No active advisor account matches this GUC email'
      });
    }

    res.status(200).json({
      advisor: {
        fullName: advisor.fullName,
        email: advisor.email,
        isInAdvisingSystem: Boolean(advisor.isInAdvisingSystem)
      }
    });
  } catch {
    res.status(500).json({
      message: 'Unable to look up this advisor'
    });
  }
};

exports.addAdvisor = async (req, res) => {
  const email = normalizeAdvisorEmail(req.body.email);

  if (!isGucStaffEmail(email)) {
    return res.status(400).json({
      message: 'Enter a valid advisor email ending in @guc.edu.eg'
    });
  }

  try {
    const advisor = await findAdvisorByEmail(email);

    if (!advisor) {
      return res.status(404).json({
        message: 'No active advisor account matches this GUC email'
      });
    }

    if (advisor.isInAdvisingSystem) {
      return res.status(409).json({
        message: 'This advisor is already in the advising system'
      });
    }

    advisor.isInAdvisingSystem = true;
    await advisor.save();

    res.status(201).json({
      message: 'Advisor added to the advising system',
      advisor: {
        fullName: advisor.fullName,
        email: advisor.email,
        isInAdvisingSystem: true
      }
    });
  } catch (error) {
    console.error('Unable to add advisor:', error.message);
    res.status(500).json({
      message: 'Unable to add this advisor'
    });
  }
};