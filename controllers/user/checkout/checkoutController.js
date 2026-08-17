import crypto from "crypto";
import Razorpay from "razorpay";
import { creditWallet, debitWallet, getOrCreateWallet } from "../../../service/user/wallet.service.js";
import User from "../../../models/userschema.js";
import Address from "../../../models/Address.js";
import Cart from "../../../models/cart.js";
import Product from "../../../models/products.js";
import Coupon from "../../../models/coupon.js";
import Order from "../../../models/Order.js";
import Wallet from "../../../models/walletModel.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

const getCheckoutPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
      return res.redirect("/login");
    }

    const addresses = await Address
      .find({ user: userId })
      .sort({ isDefault: -1, createdAt: -1 });

    const cart = await Cart.findOne({ user: userId })
      .populate({
        path: "items.product",
        populate: { path: "category" }
      })
      .populate("coupon");

    const coupons = await Coupon.find({
      isActive: true,
      expiryDate: { $gt: new Date() }
    }).sort({ createdAt: -1 });

    let cartTotalMrp = 0;
    let subtotal = 0;
    let formattedItems = [];
    let couponDiscount = 0;
    let appliedCouponCode = null;
    let shippingCost = 0;

    if (!cart || cart.items.length === 0) {
      return res.status(STATUS_CODES.OK).render("user/home/checkoutPage", {
        addresses,
        items: [],
        cartTotalMrp: 0,
        couponDiscount: 0,
        subtotal: 0,
        productDiscountTotal: 0,
        cartSubtotalAfterDiscount: 0,
        shippingCost: 0,
        gst: 0,
        finalPayable: 0,
        appliedCouponCode: null,
        coupons,
        razorpayKey: process.env.RAZORPAY_KEY_ID,
        stockMessages: []
      });
    }

    const stockMessages = [];

    for (const item of cart.items) {
      const product = item.product;

      if (!product || product.isDeleted || !product.isActive || product.isBlocked) {
        stockMessages.push(`A product in your cart is no longer available and was removed.`);
        continue;
      }

      if (!item.variant) continue;

      const variant = product.variants?.find(
        v => v._id.toString() === item.variant.toString()
      );

      if (!variant) continue;

      if (item.quantity > variant.stock) {
        if (variant.stock <= 0) {
          stockMessages.push(`"${product.name}" is now out of stock and was removed.`);
        } else {
          stockMessages.push(`"${product.name}" quantity was reduced from ${item.quantity} to ${variant.stock} (available stock).`);
          item.quantity = variant.stock;
          item._wasClamped = true;
        }
      }
    }

    cart.items = cart.items.filter(item => {
      const product = item.product;

      if (item._wasClamped) return true;

      return (
        product &&
        product.isActive &&
        !product.isDeleted &&
        !product.isBlocked &&
        item.variant &&
        product.variants?.some(
          v => v._id.toString() === item.variant.toString() && v.stock > 0
        )
      );
    });

    await cart.save();

    let productDiscountTotal = 0;
    formattedItems = cart.items.map(item => {
      const product = item.product;

      const variant = product.variants.find(
        v => v._id.toString() === item.variant.toString()
      );

      if (!variant) return null;

      const originalPrice = variant.price || 0;

      let productOffer = 0;
      if (product.offer?.isActive) {
        const now = new Date();
        const offerValid =
          product.offer.startDate <= now &&
          product.offer.endDate >= now &&
          product.offer.discountValue > 0;

        if (offerValid && product.offer.discountType === 'percentage') {
          productOffer = product.offer.discountValue;
        }
      } else {
        productOffer = product.discount || 0;
      }
      const categoryOffer = product.category?.categoryOffer || 0;
      const bestOffer = Math.max(productOffer, categoryOffer);

      const discountedPrice = originalPrice - (originalPrice * bestOffer / 100);
      const price = Math.round(discountedPrice);
      const mrp = originalPrice;
      const savedAmount = originalPrice - price;

      productDiscountTotal += savedAmount * item.quantity;
      subtotal += price * item.quantity;
      cartTotalMrp += mrp * item.quantity;

      const category = product.category;
      if (category?.shippingCharge) {
        shippingCost += category.shippingCharge * item.quantity;
      }

      const image = product.images?.length ? product.images[0] : "no-image.png";

      return {
        id: product._id,
        productId: product._id,
        variantId: variant._id,
        name: product.name,
        image,
        quantity: item.quantity,
        price,
        mrp,
        originalPrice,
        total: price * item.quantity,
        offerPercentage: bestOffer,
        hasOffer: bestOffer > 0,
        stock: variant.stock || 0,
        variant: variant.name || "Default"
      };
    }).filter(Boolean);

    if (
      cart.coupon &&
      cart.coupon.isActive &&
      new Date(cart.coupon.expiryDate) > new Date()
    ) {
      const coupon = cart.coupon;

      if (subtotal >= coupon.minPurchase) {
        if (coupon.discountType === "percentage") {
          couponDiscount = (subtotal * coupon.discountValue) / 100;
          if (coupon.maxDiscount) {
            couponDiscount = Math.min(couponDiscount, coupon.maxDiscount);
          }
        } else {
          couponDiscount = coupon.discountValue;
        }

        couponDiscount = Math.min(couponDiscount, subtotal);
        appliedCouponCode = coupon.code;
      } else {
        cart.coupon = null;
        cart.couponCode = null;
        cart.couponDiscount = 0;
        await cart.save();
      }
    }

    cart.couponDiscount = couponDiscount;
    await cart.save();

    let cartSubtotalAfterDiscount = subtotal - couponDiscount;
    if (cartSubtotalAfterDiscount < 0) cartSubtotalAfterDiscount = 0;

    const gst = cartSubtotalAfterDiscount * 0.18;
    const finalPayable = cartSubtotalAfterDiscount + gst + shippingCost;

    return res.status(STATUS_CODES.OK).render("user/home/checkoutPage", {
      addresses,
      items: formattedItems,
      cartTotalMrp,
      subtotal,
      couponDiscount,
      cartSubtotalAfterDiscount,
      shippingCost,
      gst,
      finalPayable,
      appliedCouponCode,
      coupons,
      productDiscountTotal,
      razorpayKey: process.env.RAZORPAY_KEY_ID,
      stockMessages
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: null,
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const createOrder = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const { selectedAddress, paymentMethod, appliedCoupon } = req.body;
    let couponDiscount = 0;
    let appliedCouponCode = null;

    if (!selectedAddress) {
      req.flash("error", "Please select a shipping address");
      return res.redirect("/checkout");
    }

    if (!paymentMethod) {
      req.flash("error", "Please select a payment method");
      return res.redirect("/checkout");
    }

    
    if (paymentMethod === 'razorpay' && !req.session.paymentVerified) {
      req.flash("error", "Payment verification required before placing this order");
      return res.redirect("/checkout");
    }

    const address = await Address.findOne({ _id: selectedAddress, user: userId });
    if (!address) {
      req.flash("error", "Invalid address selected");
      return res.redirect("/checkout");
    }

    const cart = await Cart.findOne({ user: userId })
      .populate({
        path: "items.product",
        populate: { path: "category" }
      });

    if (!cart || cart.items.length === 0) {
      req.flash("error", "Your cart is empty");
      return res.redirect("/cart");
    }

    let subtotal = 0;
    let shippingCost = 0;
    const orderItems = [];

    for (const item of cart.items) {
      const product = item.product;

   
      if (!product || product.isDeleted || !product.isActive || product.isBlocked) {
        req.flash("error", `"${product?.name || 'A product'}" is no longer available`);
        return res.redirect("/cart");
      }

      if (!item.variant) {
        req.flash("error", "Invalid item found in your cart");
        return res.redirect("/cart");
      }

      const variant = product.variants.find(
        v => v._id.toString() === item.variant.toString()
      );

      if (!variant) {
        req.flash("error", "Product variant not found");
        return res.redirect("/cart");
      }

      if (item.quantity > variant.stock) {
        req.flash("error", `Only ${variant.stock} unit(s) available for "${product.name}"`);
        return res.redirect("/cart");
      }

      const originalPrice = variant.price || 0;

      let productOffer = 0;
      if (product.offer?.isActive) {
        const now = new Date();
        const offerValid =
          new Date(product.offer.startDate) <= now &&
          new Date(product.offer.endDate) >= now &&
          product.offer.discountValue > 0;

        if (offerValid && product.offer.discountType === 'percentage') {
          productOffer = product.offer.discountValue;
        }
      } else {
        productOffer = product.discount || 0;
      }
      const categoryOffer = product.category?.categoryOffer || 0;
      const bestOffer = Math.max(productOffer, categoryOffer);
      const price = Math.round(originalPrice - (originalPrice * bestOffer / 100));

      subtotal += price * item.quantity;

      const category = product.category;
      if (category?.shippingCharge) {
        shippingCost += category.shippingCharge;
      }

      orderItems.push({
        product: product._id,
        quantity: item.quantity,
        price,
        originalPrice,
        offerPercentage: bestOffer,
        variantName: variant.name || "Default",
        variantId: variant._id
      });
    }

    const finalCouponCode = req.session.appliedCoupon?.code || appliedCoupon || null;

    if (finalCouponCode) {
      const coupon = await Coupon.findOne({
        code: finalCouponCode.toUpperCase(),
        isActive: true
      });

      if (
        coupon &&
        coupon.expiryDate > new Date() &&
        subtotal >= coupon.minPurchase
      ) {
        const overGlobalLimit = coupon.maxUsage > 0 && coupon.usedCount >= coupon.maxUsage;
        const userUsage = coupon.usedBy.find(u => u.user.toString() === userId.toString());
        const overUserLimit = userUsage && userUsage.count >= coupon.usagePerUser;

        if (!overGlobalLimit && !overUserLimit) {
          appliedCouponCode = coupon.code;

          if (coupon.discountType === "percentage") {
            couponDiscount = (subtotal * coupon.discountValue) / 100;
            if (coupon.maxDiscount) {
              couponDiscount = Math.min(couponDiscount, coupon.maxDiscount);
            }
          } else {
            couponDiscount = coupon.discountValue;
          }

          couponDiscount = Math.min(couponDiscount, subtotal);

          coupon.usedCount += 1;
          if (userUsage) {
            userUsage.count += 1;
          } else {
            coupon.usedBy.push({ user: userId, count: 1 });
          }
          await coupon.save();
        }
      }
    }

    req.session.appliedCoupon = null;

    const subtotalAfterDiscount = subtotal - couponDiscount;
    const gstAmount = subtotalAfterDiscount * 0.18;
    const totalAmount = subtotalAfterDiscount + gstAmount + shippingCost;

    const orderCount = await Order.countDocuments();
    const orderId = `ZF-${String(orderCount + 1).padStart(6, "0")}`;

    let paymentStatus = STATUS_CODES.ORDER_PENDING;

    if (paymentMethod === 'wallet') {
      try {
        const wallet = await getOrCreateWallet(userId);
        if (wallet.balance < totalAmount) {
          req.flash('error', 'Insufficient wallet balance');
          return res.redirect('/checkout');
        }
      } catch (err) {
        req.flash('error', 'Wallet check failed');
        return res.redirect('/checkout');
      }
      paymentStatus = STATUS_CODES.PAYMENT_PROCESSING ?? STATUS_CODES.ORDER_PROCESSING;
    }

    const newOrder = new Order({
      user: userId,
      orderId,
      items: orderItems.map(item => ({
        product: item.product,
        variantId: item.variantId,
        variantName: item.variantName,
        quantity: item.quantity,
        price: item.price,
        originalPrice: item.originalPrice,
        offerPercentage: item.offerPercentage,
        status: STATUS_CODES.CART_ITEM_ACTIVE
      })),
      address: selectedAddress,
      paymentMethod,
      totalAmount,
      status: paymentStatus,
      appliedCoupon: appliedCouponCode,
      couponDiscount,
      subtotal,
      gstAmount,
      shippingCost
    });

    await newOrder.save();

   
    if (paymentMethod === 'razorpay') {
      delete req.session.paymentVerified;
    }

    
    try {
      if (paymentMethod === 'wallet') {
        await debitWallet(
          userId,
          totalAmount,
          `Payment for order #${orderId}`,
          newOrder._id
        );
      }

      const orderCount2 = await Order.countDocuments({ user: userId });
      if (orderCount2 === 1) {
        const user = await User.findById(userId);
        if (user?.referredBy) {
          const REFERRAL_REWARD = 100;

          await creditWallet(
            user.referredBy,
            REFERRAL_REWARD,
            `Referral reward — ${user.username} placed their first order`,
            newOrder._id
          );

          await creditWallet(
            userId,
            REFERRAL_REWARD,
            'Welcome bonus — referral reward',
            newOrder._id
          );
        }
      }

      for (const item of cart.items) {
        await Product.updateOne(
          { _id: item.product._id, 'variants._id': item.variant },
          { $inc: { 'variants.$.stock': -item.quantity } }
        );
      }

      await Cart.findOneAndDelete({ user: userId });

    } catch (postOrderError) {
     
      console.error(`Post-order processing failed for order ${orderId}:`, postOrderError);
    }

    return res.redirect(`/order-success/${newOrder._id}`);

  } catch (error) {
    console.error("createOrder error:", error);
    req.flash("error", STATUS_MESSAGES.INTERNAL_ERROR);
    return res.redirect("/checkout");
  }
};

const applyCoupon = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { couponCode } = req.body;

    if (!couponCode) {
      return res.status(STATUS_CODES.OK).json({ success: false, message: "Enter coupon code" });
    }

    const cart = await Cart.findOne({ user: userId }).populate({
      path: "items.product",
      populate: { path: "category" }
    });

    if (!cart || cart.items.length === 0) {
      return res.status(STATUS_CODES.OK).json({ success: false, message: "Cart is empty" });
    }

    let subtotal = 0;
    let shippingCost = 0;

    for (const item of cart.items) {
      const product = item.product;

      
      if (!product || !item.variant) continue;

      const variant = product.variants.find(
        v => v._id.toString() === item.variant.toString()
      );
      if (!variant) continue;

      const originalPrice = variant.price || 0;

      let productOffer = 0;
      if (product.offer?.isActive) {
        const now = new Date();
        const offerValid =
          new Date(product.offer.startDate) <= now &&
          new Date(product.offer.endDate) >= now &&
          product.offer.discountValue > 0;

        if (offerValid && product.offer.discountType === 'percentage') {
          productOffer = product.offer.discountValue;
        }
      } else {
        productOffer = product.discount || 0;
      }

      const categoryOffer = product.category?.categoryOffer || 0;
      const bestOffer = Math.max(productOffer, categoryOffer);
      const price = Math.round(originalPrice - (originalPrice * bestOffer / 100));

      subtotal += price * item.quantity;

      if (product.category?.shippingCharge) {
        shippingCost += product.category.shippingCharge;
      }
    }

    const coupon = await Coupon.findOne({
      code: couponCode.toUpperCase(),
      isActive: true
    });

    if (!coupon) {
      return res.status(STATUS_CODES.OK).json({ success: false, message: "Invalid coupon" });
    }

    if (coupon.expiryDate < new Date()) {
      return res.status(STATUS_CODES.OK).json({ success: false, message: "Coupon expired" });
    }

    if (subtotal < coupon.minPurchase) {
      return res.status(STATUS_CODES.OK).json({
        success: false,
        message: `Minimum ₹${coupon.minPurchase} required`
      });
    }

    if (coupon.maxUsage > 0 && coupon.usedCount >= coupon.maxUsage) {
      return res.status(STATUS_CODES.OK).json({ success: false, message: "Coupon usage limit reached" });
    }

    const userUsage = coupon.usedBy.find(u => u.user.toString() === userId.toString());
    if (userUsage && userUsage.count >= coupon.usagePerUser) {
      return res.status(STATUS_CODES.OK).json({ success: false, message: "You have already used this coupon" });
    }

    let discount = 0;

    if (coupon.discountType === "percentage") {
      discount = (subtotal * coupon.discountValue) / 100;
      if (coupon.maxDiscount) {
        discount = Math.min(discount, coupon.maxDiscount);
      }
    } else {
      discount = coupon.discountValue;
    }

    discount = Math.min(discount, subtotal);

    const subtotalAfterDiscount = subtotal - discount;

    cart.coupon = coupon._id;
    cart.couponCode = coupon.code;
    cart.couponDiscount = discount;

    await cart.save();

    req.session.appliedCoupon = { code: coupon.code, discount };

    return res.status(STATUS_CODES.OK).json({
      success: true,
      couponDiscount: discount,
      subtotalAfterDiscount,
      shippingCost
    });

  } catch (err) {
    console.error(err);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({ success: false, message: STATUS_MESSAGES.INTERNAL_ERROR });
  }
};

const initiateRazorpayOrder = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { selectedAddress, appliedCoupon } = req.body;

    if (!selectedAddress) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({ success: false, message: "Please select an address" });
    }

    const address = await Address.findOne({ _id: selectedAddress, user: userId });
    if (!address) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({ success: false, message: "Invalid address selected" });
    }

    const cart = await Cart.findOne({ user: userId }).populate({
      path: "items.product",
      populate: { path: "category" }
    });

    if (!cart || cart.items.length === 0) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({ success: false, message: "Your cart is empty" });
    }

    let subtotal = 0;
    let shippingCost = 0;
    const orderItems = [];

    for (const item of cart.items) {
      const product = item.product;

      if (!product || product.isDeleted || !product.isActive || product.isBlocked) {
        return res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: `"${product?.name || 'A product'}" is no longer available`
        });
      }
      if (!item.variant) {
        return res.status(STATUS_CODES.BAD_REQUEST).json({ success: false, message: "Invalid item found in your cart" });
      }

      const variant = product.variants.find(v => v._id.toString() === item.variant.toString());
      if (!variant) {
        return res.status(STATUS_CODES.BAD_REQUEST).json({ success: false, message: "Product variant not found" });
      }
      if (item.quantity > variant.stock) {
        return res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: `Only ${variant.stock} unit(s) available for "${product.name}"`
        });
      }

      const originalPrice = variant.price || 0;
      let productOffer = 0;

      if (product.offer?.isActive) {
        const now = new Date();
        const offerValid =
          new Date(product.offer.startDate) <= now &&
          new Date(product.offer.endDate) >= now &&
          product.offer.discountValue > 0;
        if (offerValid && product.offer.discountType === 'percentage') {
          productOffer = product.offer.discountValue;
        }
      } else {
        productOffer = product.discount || 0;
      }

      const categoryOffer = product.category?.categoryOffer || 0;
      const bestOffer = Math.max(productOffer, categoryOffer);
      const price = Math.round(originalPrice - (originalPrice * bestOffer / 100));

      subtotal += price * item.quantity;
      if (product.category?.shippingCharge) shippingCost += product.category.shippingCharge;

      orderItems.push({
        product: product._id,
        quantity: item.quantity,
        price,
        originalPrice,
        offerPercentage: bestOffer,
        variantName: variant.name || "Default",
        variantId: variant._id
      });
    }

    let couponDiscount = 0;
    let appliedCouponCode = null;
    const finalCouponCode = req.session.appliedCoupon?.code || appliedCoupon || null;

    if (finalCouponCode) {
      const coupon = await Coupon.findOne({ code: finalCouponCode.toUpperCase(), isActive: true });

      if (coupon && coupon.expiryDate > new Date() && subtotal >= coupon.minPurchase) {
        const overGlobalLimit = coupon.maxUsage > 0 && coupon.usedCount >= coupon.maxUsage;
        const userUsage = coupon.usedBy.find(u => u.user.toString() === userId.toString());
        const overUserLimit = userUsage && userUsage.count >= coupon.usagePerUser;

        if (!overGlobalLimit && !overUserLimit) {
          appliedCouponCode = coupon.code;
          couponDiscount = coupon.discountType === "percentage"
            ? Math.min((subtotal * coupon.discountValue) / 100, coupon.maxDiscount || Infinity)
            : coupon.discountValue;
          couponDiscount = Math.min(couponDiscount, subtotal);

          coupon.usedCount += 1;
          if (userUsage) userUsage.count += 1;
          else coupon.usedBy.push({ user: userId, count: 1 });
          await coupon.save();
        }
      }
    }
    req.session.appliedCoupon = null;

    const subtotalAfterDiscount = subtotal - couponDiscount;
    const gstAmount = subtotalAfterDiscount * 0.18;
    const totalAmount = subtotalAfterDiscount + gstAmount + shippingCost;

    const newOrder = new Order({
      user: userId,
      items: orderItems,
      address: selectedAddress,
      paymentMethod: 'razorpay',
      totalAmount,
      status: 'Pending',
      appliedCoupon: appliedCouponCode,
      couponDiscount,
      subtotal,
      gstAmount,
      shippingCost,
      paymentDetails: { status: 'Pending' }
    });
    await newOrder.save();

    const rzpOrder = await razorpay.orders.create({
      amount: Math.round(totalAmount * 100),
      currency: "INR",
      receipt: newOrder.orderId,
      payment_capture: 1
    });

    newOrder.paymentDetails.razorpayOrderId = rzpOrder.id;
    await newOrder.save();

    return res.status(STATUS_CODES.OK).json({
      success: true,
      dbOrderId: newOrder._id,
      order: rzpOrder,
      key: process.env.RAZORPAY_KEY_ID
    });

  } catch (error) {
    console.error("initiateRazorpayOrder error:", error);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const createRazorpayOrder = async (req, res) => {
  try {
    let { amount } = req.body;
    amount = Number(amount);

    if (!amount || amount <= 0) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid amount"
      });
    }

    const options = {
      amount: Math.round(amount * 100),
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
      payment_capture: 1
    };

    if (req.body.selectedAddress) {
      req.session.lastSelectedAddress = req.body.selectedAddress;
    }
    req.session.lastPaymentMethod = 'razorpay';
    req.session.lastRazorpayAmount = amount;

    const order = await razorpay.orders.create(options);

    return res.status(STATUS_CODES.OK).json({
      success: true,
      order,
      key: process.env.RAZORPAY_KEY_ID
    });

  } catch (error) {
    console.error("createRazorpayOrder error:", error);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const verifyRazorpayPayment = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, dbOrderId } = req.body;

    const order = await Order.findById(dbOrderId).populate("items.product");
    if (!order) {
      return res.status(STATUS_CODES.NOT_FOUND).json({ success: false, message: "Order not found" });
    }

    const generatedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (generatedSignature !== razorpay_signature) {
      order.paymentDetails.status = 'Failed';
      order.paymentDetails.failureReason = 'Signature verification failed';
      order.paymentDetails.failureCode = 'SIGNATURE_MISMATCH';
      order.paymentDetails.failedAt = new Date();
      order.paymentDetails.attempts.push({
        transactionId: razorpay_payment_id,
        code: 'SIGNATURE_MISMATCH',
        reason: 'Signature verification failed',
        amount: order.totalAmount
      });
      await order.save();

      return res.status(STATUS_CODES.BAD_REQUEST).json({ success: false, message: STATUS_MESSAGES.PAYMENT_FAILED });
    }

    order.paymentDetails.status = 'Success';
    order.paymentDetails.razorpayPaymentId = razorpay_payment_id;
    order.status = 'Paid';
    await order.save();

    const userId = order.user;

    for (const item of order.items) {
      await Product.updateOne(
        { _id: item.product._id, 'variants._id': item.variantId },
        { $inc: { 'variants.$.stock': -item.quantity } }
      );
    }

    const successfulOrderCount = await Order.countDocuments({ user: userId, 'paymentDetails.status': 'Success' });
    if (successfulOrderCount === 1) {
      const user = await User.findById(userId);
      if (user?.referredBy) {
        const REFERRAL_REWARD = 100;
        await creditWallet(user.referredBy, REFERRAL_REWARD, `Referral reward — ${user.username} placed their first order`, order._id);
        await creditWallet(userId, REFERRAL_REWARD, 'Welcome bonus — referral reward', order._id);
      }
    }

    await Cart.findOneAndDelete({ user: userId });

    return res.status(STATUS_CODES.OK).json({
      success: true,
      message: STATUS_MESSAGES.PAYMENT_SUCCESS,
      redirect: `/order-success/${order._id}`
    });

  } catch (error) {
    console.error("verifyRazorpayPayment error:", error);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({ success: false, message: STATUS_MESSAGES.INTERNAL_ERROR });
  }
};


const markRazorpayPaymentFailed = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { dbOrderId, code, reason, transactionId } = req.body;

    const order = await Order.findOne({ _id: dbOrderId, user: userId });
    if (!order) {
      return res.status(STATUS_CODES.NOT_FOUND).json({ success: false, message: "Order not found" });
    }

    order.paymentDetails.status = 'Failed';
    order.paymentDetails.failureReason = reason || 'Payment could not be completed';
    order.paymentDetails.failureCode = code || 'PAYMENT_FAILED';
    order.paymentDetails.failedAt = new Date();
    order.paymentDetails.attempts.push({
      transactionId: transactionId || '',
      code: code || 'PAYMENT_FAILED',
      reason: reason || 'Payment could not be completed',
      amount: order.totalAmount
    });

    await order.save();
    return res.status(STATUS_CODES.OK).json({ success: true });

  } catch (error) {
    console.error("markRazorpayPaymentFailed error:", error);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({ success: false });
  }
};

const retryRazorpayPayment = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;

    const order = await Order.findOne({ _id: id, user: userId, paymentMethod: 'razorpay' })
      .populate("items.product");

    if (!order) {
      return res.status(STATUS_CODES.NOT_FOUND).json({ success: false, message: "Order not found" });
    }

    if (order.paymentDetails.status === 'Success') {
      return res.status(STATUS_CODES.BAD_REQUEST).json({ success: false, message: "This order is already paid" });
    }

    for (const item of order.items) {
      const variant = item.product?.variants?.find(v => v._id.toString() === item.variantId.toString());
      if (!variant || variant.stock < item.quantity) {
        return res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: `"${item.product?.name || 'A product'}" no longer has enough stock to retry this order`
        });
      }
    }

    const rzpOrder = await razorpay.orders.create({
      amount: Math.round(order.totalAmount * 100),
      currency: "INR",
      receipt: order.orderId,
      payment_capture: 1
    });

    order.paymentDetails.razorpayOrderId = rzpOrder.id;
    await order.save();

    return res.status(STATUS_CODES.OK).json({
      success: true,
      dbOrderId: order._id,
      order: rzpOrder,
      key: process.env.RAZORPAY_KEY_ID
    });

  } catch (error) {
    console.error("retryRazorpayPayment error:", error);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({ success: false, message: STATUS_MESSAGES.INTERNAL_ERROR });
  }
};

const saveCheckoutSession = async (req, res) => {
  try {
    const { selectedAddress, appliedCoupon } = req.body;
    req.session.lastSelectedAddress = selectedAddress;
    req.session.lastAppliedCoupon = appliedCoupon || null;
    req.session.lastPaymentMethod = 'razorpay';
    return res.status(STATUS_CODES.OK).json({ success: true });
  } catch (err) {
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({ success: false, message: STATUS_MESSAGES.INTERNAL_ERROR });
  }
};

export {
  getCheckoutPage, createOrder, saveCheckoutSession,initiateRazorpayOrder,markRazorpayPaymentFailed,
  applyCoupon, createRazorpayOrder ,verifyRazorpayPayment, retryRazorpayPayment
};