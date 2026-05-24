import mongoose from "mongoose";

const cartSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },

  items: [
    {
      product: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "products", // must match model name
        required: true
      },

      variant: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
      },

      quantity: {
        type: Number,
        default: 1,
        min: 1
      }
    }
  ],
    coupon: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Coupon",
    default: null
  },

  couponCode: {
    type: String,
    default: null
  },

  couponDiscount: {
    type: Number,
    default: 0
  }

}, { timestamps: true });

export default mongoose.model("Cart", cartSchema);
