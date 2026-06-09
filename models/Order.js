import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'products',
    required: true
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
    enum: ['Active', 'Cancelled'],
    default: 'Active'
  },
  cancellationReason: {
    type: String,
    default: ''
  }
}, { _id: false });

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
    enum: ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Return Requested', 'Returned','Paid'],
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
}
}, { timestamps: true });

// Generate unique order ID before saving
orderSchema.pre('save', async function(next) {
  if (!this.orderId) {
    const count = await this.constructor.countDocuments();
    this.orderId = `ZF-${String(count + 1).padStart(6, '0')}`;
  }
});

// Create indexes for better performance
orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ orderId: 1 });
orderSchema.index({ status: 1 });
orderSchema.index({ paymentMethod: 1 });
orderSchema.index({ createdAt: -1 });

export default mongoose.model('Order', orderSchema);
