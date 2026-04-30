// models/refundModel.js

import mongoose from "mongoose";

const refundSchema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

  product: { type: mongoose.Schema.Types.ObjectId, ref: "products" },

  orderId: String,
  productName: String,
  productImage: String,

  amount: Number,
  reason: String,

  status: {
    type: String,
    enum: ["Requested", "Approved", "Refunded", "Rejected"],
    default: "Requested"
  },
  adminStatus: {
    type: String,
    enum: ["Requested", "Approved", "Refunded", "Rejected"],
    default: "Requested"
  },

  adminNotes: String

}, { timestamps: true });

export default mongoose.model("Refund", refundSchema);