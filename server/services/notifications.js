const Notification = require('../models/Notification');
const User = require('../models/User');

exports.notifyUser = async (user, title, message) => {
  if (!user?._id) return;
  try { await Notification.create({ user: user._id, title, message }); }
  catch (error) { console.error('Unable to create in-app notification:', error.message); }
};

exports.notifyCoordinators = async (title, message) => {
  try {
    const coordinators = await User.find({ role: 'coordinator', isActive: true }).select('_id').lean();
    await Promise.all(coordinators.map((coordinator) => exports.notifyUser(coordinator, title, message)));
  } catch (error) { console.error('Unable to notify coordinators:', error.message); }
};
