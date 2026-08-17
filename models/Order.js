import mongoose from 'mongoose';
const orderItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'products',
    required: true
  },
  variantId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  variantName: {
    type: String,
    default: ''
  },
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  price: {
    type: Number,
    required: true,
    min: 0
  },
  originalPrice: { type: Number, default: 0 },
  offerPercentage: { type: Number, default: 0 },
  status: {
    type: String,
    enum: ['Active', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Return Requested', 'Returned'],
    default: 'Active'
  },
  cancellationReason: {
    type: String,
    default: ''
  },
   statusHistory: [{
    status: {
      type: String,
      enum: ['Active', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Return Requested', 'Returned']
    },
    updatedAt: {
      type: Date,
      default: Date.now
    },
    note: String
  }]
});

const orderSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  orderId: {
    type: String,
    unique: true,
    required: true
  },
  items: [orderItemSchema],
  address: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Address',
    required: true
  },
  paymentMethod: {
    type: String,
    enum: ['wallet', 'cod', 'razorpay'],
    required: true
  },
  totalAmount: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Return Requested', 'Returned', 'Paid', 'Partially Cancelled'],
    default: 'Pending'
  },
  cancellationReason: {
    type: String,
    default: ''
  },
  returnReason: {
    type: String,
    default: ''
  },
  trackingNumber: {
    type: String,
    default: ''
  },
  estimatedDelivery: {
    type: Date
  },
  deliveredAt: {
    type: Date
  },
  notes: {
    type: String,
    default: ''
  },
  appliedCoupon: {
  type: String,
  default: ''
},
couponDiscount: {
  type: Number,
  default: 0
},
subtotal: {
  type: Number,
  default: 0
},
gstAmount: {
  type: Number,
  default: 0
},
shippingCost: {
  type: Number,
  default: 0
},
paymentDetails: {
  status: {
    type: String,
    enum: ['Pending', 'Success', 'Failed'],
    default: 'Pending'
  },
  razorpayOrderId: { type: String, default: '' },
  razorpayPaymentId: { type: String, default: '' },
  failureReason: { type: String, default: '' },
  failureCode: { type: String, default: '' },
  failedAt: { type: Date },
  attempts: [{
    transactionId: { type: String, default: '' },
    code: { type: String, default: '' },
    reason: { type: String, default: '' },
    amount: { type: Number, default: 0 },
    attemptedAt: { type: Date, default: Date.now }
  }]
}
}, { timestamps: true });

orderSchema.pre('validate', async function(next) {
    if (!this.orderId) {
      const count = await this.constructor.countDocuments();
      this.orderId = `ZF-${String(count + 1).padStart(6, '0')}`;
    }
  });

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ orderId: 1 });
orderSchema.index({ status: 1 });
orderSchema.index({ paymentMethod: 1 });
orderSchema.index({ createdAt: -1 });

export default mongoose.model('Order', orderSchema);
