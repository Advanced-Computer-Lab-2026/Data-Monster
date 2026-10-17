const Notification = require('../models/Notification');
const User = require('../models/User');

exports.notifyUser = async (user, title, message) => {
  if (!user?._id) return;
  try { await Notification.create({ user: user._id, title, message }); }
  catch (error) { console.error('Unable to create in-app notification:', error.message); }
};

exports.notifyUserOnce = async (user, title, message, dedupeKey) => {
  if (!user?._id || !dedupeKey) return;
  try {
    await Notification.updateOne(
      { user: user._id, dedupeKey },
      { $setOnInsert: { user: user._id, title, message, dedupeKey } },
      { upsert: true }
    );
  } catch (error) { console.error('Unable to create one-time notification:', error.message); }
};

exports.notifyCoordinators = async (title, message) => {
  try {
    const coordinators = await User.find({ role: 'coordinator', isActive: true }).select('_id').lean();
    await Promise.all(coordinators.map((coordinator) => exports.notifyUser(coordinator, title, message)));
  } catch (error) { console.error('Unable to notify coordinators:', error.message); }
};
