const StudentChatMessage = require('../models/StudentChatMessage');
const StaffChatMessage = require('../models/StaffChatMessage');

const models = { students: StudentChatMessage, staff: StaffChatMessage };

exports.listMessages = async (req, res) => {
  const Model = models[req.params.room];
  if (!Model) return res.status(404).json({ message: 'Chat room not found.' });
  try {
    const messages = await Model.find({}).sort({ createdAt: 1 }).lean();
    res.json({ messages });
  } catch { res.status(500).json({ message: 'Unable to load chat messages.' }); }
};

exports.sendMessage = async (req, res) => {
  const Model = models[req.params.room];
  if (!Model) return res.status(404).json({ message: 'Chat room not found.' });
  const message = String(req.body.message || '').trim();
  if (!message || message.length > 250) return res.status(400).json({ message: 'Messages must contain 1–250 characters.' });
  try {
    const created = await Model.create({ sender: req.user._id, senderName: req.user.fullName, senderRole: req.user.role, message });
    res.status(201).json({ item: created, message: 'Message sent.' });
  } catch { res.status(500).json({ message: 'Unable to send your message.' }); }
};

exports.deleteMessage = async (req, res) => {
  const Model = models[req.params.room];
  if (!Model) return res.status(404).json({ message: 'Chat room not found.' });
  try {
    const item = await Model.findById(req.params.id);
    if (!item) return res.status(404).json({ message: 'Message not found.' });
    const isAuthor = String(item.sender) === String(req.user._id);
    const canModerate = req.params.room === 'staff' && req.user.role === 'administrator';
    if (!isAuthor && !canModerate) return res.status(403).json({ message: 'You can delete only your own messages.' });
    await item.deleteOne();
    res.json({ message: 'Message deleted.' });
  } catch { res.status(500).json({ message: 'Unable to delete this message.' }); }
};

