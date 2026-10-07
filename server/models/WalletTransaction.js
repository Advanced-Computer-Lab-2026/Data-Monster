const mongoose = require('mongoose');

const WalletTransactionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ['refund', 'payment'], required: true },
  amount: { type: Number, required: true, min: 0 },
  relatedType: { type: String, enum: ['request', 'payment'], required: true },
  relatedId: { type: String, required: true, trim: true },
  description: { type: String, trim: true },
  balanceAfter: { type: Number, required: true, min: 0 }
}, { timestamps: { createdAt: true, updatedAt: false } });

module.exports = mongoose.model('WalletTransaction', WalletTransactionSchema);
