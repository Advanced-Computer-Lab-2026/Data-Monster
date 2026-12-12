const StudentChatMessage = require('../models/StudentChatMessage');
const StaffChatMessage = require('../models/StaffChatMessage');
const AdvisorChatMessage = require('../models/AdvisorChatMessage');
const User = require('../models/User');

const models = { students: StudentChatMessage, staff: StaffChatMessage };

async function advisorConversation(req) {
  let student;
  let advisor;
  if (req.user.role === 'advisingStudent') {
    student = req.user;
    if (!student.assignedAdvisorEmail) return { student, advisor: null, error: 'No advisor is assigned to your account yet. Please contact the advising office.' };
    advisor = await User.findOne({ email: student.assignedAdvisorEmail, role: 'advisor', isActive: true });
    if (!advisor) return { student, advisor: null, error: 'Your assigned advisor account is unavailable. Please contact the advising office.' };
  } else if (req.user.role === 'advisor' && req.params.studentId !== 'me') {
    student = await User.findOne({ _id: req.params.studentId, role: 'advisingStudent', assignedAdvisorEmail: req.user.email });
    advisor = student ? req.user : null;
  }
  return student && advisor ? { student, advisor } : null;
}

exports.listAdvisorMessages = async (req, res) => {
  try {
    const conversation = await advisorConversation(req);
    if (!conversation || !conversation.advisor) return res.status(conversation?.error ? 409 : 404).json({ message: conversation?.error || 'Assigned advisor conversation not found.' });
    const messages = await AdvisorChatMessage.find({ student: conversation.student._id, advisor: conversation.advisor._id }).sort({ createdAt: 1 }).lean();
    res.json({ messages, student: { id: conversation.student._id, fullName: conversation.student.fullName }, advisor: { id: conversation.advisor._id, fullName: conversation.advisor.fullName } });
  } catch { res.status(500).json({ message: 'Unable to load chat messages.' }); }
};

exports.sendAdvisorMessage = async (req, res) => {
  const message = String(req.body.message || '').trim();
  if (!message || message.length > 250) return res.status(400).json({ message: 'Messages must contain 1–250 characters.' });
  try {
    const conversation = await advisorConversation(req);
    if (!conversation || !conversation.advisor) return res.status(conversation?.error ? 409 : 404).json({ message: conversation?.error || 'Assigned advisor conversation not found.' });
    const created = await AdvisorChatMessage.create({ student: conversation.student._id, advisor: conversation.advisor._id, sender: req.user._id, senderName: req.user.fullName, senderRole: req.user.role, message });
    res.status(201).json({ item: created, message: 'Message sent.' });
  } catch { res.status(500).json({ message: 'Unable to send your message.' }); }
};

exports.deleteAdvisorMessage = async (req, res) => {
  try {
    const conversation = await advisorConversation(req);
    if (!conversation || !conversation.advisor) return res.status(conversation?.error ? 409 : 404).json({ message: conversation?.error || 'Assigned advisor conversation not found.' });
    const item = await AdvisorChatMessage.findOne({ _id: req.params.id, student: conversation.student._id, advisor: conversation.advisor._id });
    if (!item) return res.status(404).json({ message: 'Message not found.' });
    if (String(item.sender) !== String(req.user._id)) return res.status(403).json({ message: 'You can delete only your own messages.' });
    await item.deleteOne();
    res.json({ message: 'Message deleted.' });
  } catch { res.status(500).json({ message: 'Unable to delete this message.' }); }
};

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

