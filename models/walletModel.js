import mongoose from 'mongoose';

const walletTransactionSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['credit', 'debit'],
    required: true
  },
  amount: {
    type: Number,
    required: true,
    min: 0
  },
  description: {
    type: String,
    required: true
  },
  // Reference to the order if transaction is order-related
  orderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    default: null
  },
  // Running balance snapshot after this transaction
  balanceAfter: {
    type: Number,
    required: true
  }
}, { timestamps: true });

const walletSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true
  },
  balance: {
    type: Number,
    default: 0,
    min: 0
  },
  transactions: [walletTransactionSchema]
}, { timestamps: true });

// Index for fast user lookups
walletSchema.index({ user: 1 });

export default mongoose.model('Wallet', walletSchema);