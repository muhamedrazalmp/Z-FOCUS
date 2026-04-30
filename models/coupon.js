import mongoose from 'mongoose';

const couponSchema = new mongoose.Schema({
  code: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true
  },

  description: {
    type: String
  },

  discountType: {
    type: String,
    enum: ['percentage', 'fixed'],
    required: true
  },

  discountValue: {
    type: Number,
    required: true
  },

  maxDiscount: {
    type: Number // for percentage coupons
  },

  minPurchase: {
    type: Number,
    default: 0
  },

  expiryDate: {
    type: Date,
    required: true
  },

  isActive: {
    type: Boolean,
    default: true
  },

  maxUsage: {
    type: Number,
    default: 0 // 0 = unlimited
  },

  usedCount: {
    type: Number,
    default: 0
  },

  usagePerUser: {
    type: Number,
    default: 1
  },

  usedBy: [
    {
      user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      count: { type: Number, default: 1 }
    }
  ]

}, { timestamps: true });

export default mongoose.model('Coupon', couponSchema);