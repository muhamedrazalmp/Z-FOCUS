import User from "../../../models/userschema.js";
import Order from "../../../models/Order.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";
import Product from "../../../models/products.js";
import Wallet from "../../../models/walletModel.js";
import Refund from "../../../models/refundModel.js";
import mongoose from "mongoose";


const getOrderSuccessPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;

    const order = await Order.findOne({
      _id: id,
      user: userId
    })
      .populate("address")
      .populate("items.product");

    if (!order) {
      return res.redirect("/orders");
    }

    return res
      .status(STATUS_CODES.OK)
      .render("user/home/order-success", {
        order
      });

  } catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const getOrderFailedPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params; 

    const failureInfo = {
      code: req.query.code || STATUS_CODES.PAYMENT_FAILED,
      message: req.query.message || STATUS_MESSAGES.PAYMENT_FAILED,
      transactionId: req.query.transactionId || "N/A"
    };

    let order = null;

    if (id) {
      order = await Order.findOne({ _id: id, user: userId });

      if (order) {
        order.paymentDetails.status = "Failed";
        order.paymentDetails.failureReason = failureInfo.message;
        order.paymentDetails.failureCode = failureInfo.code;
        order.paymentDetails.failedAt = new Date();
        order.paymentDetails.attempts.push({
          transactionId: failureInfo.transactionId,
          code: failureInfo.code,
          reason: failureInfo.message,
          amount: req.session.lastRazorpayAmount || order.totalAmount
        });

        await order.save();
      }
    }

    return res
      .status(STATUS_CODES.OK)
      .render("user/home/order-failed", {
        error: failureInfo,
        order,
        retryAmount: req.session.lastRazorpayAmount || 0,
        lastSelectedAddress: req.session.lastSelectedAddress || "",
        lastAppliedCoupon: req.session.lastAppliedCoupon || ""
      });

  } catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const getOrders = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const search = req.query.search?.trim() || "";
    const page = parseInt(req.query.page) || 1;
    const limit = 6;

    const matchQuery = {
      user: new mongoose.Types.ObjectId(userId)
    };

    if (search) {
      matchQuery.orderId = {
        $regex: search,
        $options: "i"
      };
    }

    const total = await Order.countDocuments(matchQuery);

    const orders = await Order.find(matchQuery)
      .populate("items.product")
      .populate("address")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    for (let order of orders) {
      const refund = await Refund.findOne({
        order: order._id
      }).lean();

      order.refund = refund || null;
      order.adminStatus = refund?.status || "";
    }

    return res
      .status(STATUS_CODES.OK)
      .render("user/home/orders", {
        orders,
        search,
        currentPage: page,
        totalPages: Math.ceil(total / limit)
      });

  } catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const getOrderDetail = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;

    const order = await Order.findOne({
      _id: id,
      user: userId
    })
      .populate("items.product")
      .populate("address");

    if (!order) {
      return res.redirect("/orders");
    }

    const refund = await Refund.findOne({
       order: order._id,
       adminNotes: { $ne: 'Auto-refunded on cancellation' }
    });

    return res
      .status(STATUS_CODES.OK)
      .render("user/home/order-detail", {
        order,
        refund
      });

  } catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const GST_RATE = 0.18;

const cancelOrder = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;
    const reason = req.body?.reason || "";

    // Atomically flip status so only one request can "win" the cancellation
    const claimedOrder = await Order.findOneAndUpdate(
      {
        _id: id,
        user: userId,
        status: { $in: [STATUS_CODES.ORDER_PENDING, STATUS_CODES.ORDER_PROCESSING, "Paid"] }
      },
      { $set: { status: STATUS_CODES.ORDER_CANCELLED, cancellationReason: reason } },
      { new: false } // get the pre-update doc so we still have original item data
    );

    if (!claimedOrder) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Order cannot be cancelled at this stage"
      });
    }

    const order = claimedOrder;
    const refundEligible =
      order.paymentMethod === "wallet" ||
      (order.paymentMethod === "razorpay" && order.paymentDetails?.status === "Success");

    // Recompute the refund from what's actually still active, rather than
    // trusting order.totalAmount — it may already be stale if items were
    // individually cancelled earlier in this order's lifecycle.
    let refundTotal = 0;

    for (const item of order.items) {
      if (item.status !== STATUS_CODES.ORDER_CANCELLED) {
        await Product.findOneAndUpdate(
          { _id: item.product, "variants._id": item.variantId },
          { $inc: { "variants.$.stock": item.quantity } }
        );
        item.status = STATUS_CODES.ORDER_CANCELLED;
        item.cancellationReason = reason;

        const itemSubtotal = item.price * item.quantity;
        refundTotal += Math.round(itemSubtotal * (1 + GST_RATE));
      }
    }

    // Whole-order cancellation also refunds shipping — item-level cancellation doesn't
    refundTotal += order.shippingCost || 0;

    await Order.updateOne({ _id: order._id }, { $set: { items: order.items } });

    if (refundEligible && refundTotal > 0) {
      const wallet = await Wallet.findOneAndUpdate(
        { user: userId },
        { $inc: { balance: refundTotal } },
        { new: true, upsert: true }
      );
      wallet.transactions.push({
        type: "credit",
        amount: refundTotal,
        description: `Refund for cancelled order #${order.orderId}`,
        orderId: order._id,
        balanceAfter: wallet.balance
      });
      await wallet.save();
    }

    return res.status(STATUS_CODES.OK).json({
      success: true,
      message: refundEligible
        ? `Order cancelled. ₹${refundTotal.toLocaleString("en-IN")} refunded to your wallet.`
        : STATUS_MESSAGES.ORDER_CANCELLED
    });

  } catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const cancelOrderItem = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id, itemId } = req.params;
    const reason = req.body?.reason || "";

    const order = await Order.findOne({
      _id: id,
      user: userId
    });

    if (!order) {
      return res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: STATUS_MESSAGES.NOT_FOUND
      });
    }

    if (
      ![
        STATUS_CODES.ORDER_PENDING,
        STATUS_CODES.ORDER_PROCESSING,
        "Paid"
      ].includes(order.status)
    ) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Order cannot be modified at this stage"
      });
    }

    const item = order.items.find(
      i =>
        i.product.toString() === itemId &&
        i.status !== STATUS_CODES.ORDER_CANCELLED
    );

    if (!item) {
      return res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Item not found or already cancelled"
      });
    }

    const activeItems = order.items.filter(
      i => i.status !== STATUS_CODES.ORDER_CANCELLED
    );

    if (activeItems.length === 1) {
      return cancelOrder(req, res);
    }

    await Product.findOneAndUpdate(
      {
        _id: item.product,
        "variants._id": item.variantId
      },
      {
        $inc: {
          "variants.$.stock": item.quantity
        }
      }
    );

    item.status = STATUS_CODES.ORDER_CANCELLED;
    item.cancellationReason = reason;

    const itemSubtotal = item.price * item.quantity;
    const itemGst = itemSubtotal * GST_RATE;
    const itemRefund = Math.round(itemSubtotal + itemGst);

    await order.save();

    const refundEligible =
      order.paymentMethod === "wallet" ||
      (order.paymentMethod === "razorpay" &&
        order.paymentDetails?.status === "Success");

    if (refundEligible && itemRefund > 0) {
      const wallet = await Wallet.findOneAndUpdate(
        { user: userId },
        { $inc: { balance: itemRefund } },
        { new: true, upsert: true }
      );

      wallet.transactions.push({
        type: "credit",
        amount: itemRefund,
        description: `Refund for cancelled item in order #${order.orderId}`,
        orderId: order._id,
        balanceAfter: wallet.balance
      });

      await wallet.save();
    }

    return res.status(STATUS_CODES.OK).json({
      success: true,
      message: refundEligible
        ? `Item cancelled. ₹${itemRefund.toLocaleString("en-IN")} refunded to your wallet.`
        : STATUS_MESSAGES.ORDER_CANCELLED
    });

  } catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const returnOrder = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;
    const { reason, comments } = req.body;

    if (!reason || !reason.trim()) {
      return res.json({ success: false, message: "Please select a return reason." });
    }

    const order = await Order.findOne({ _id: id, user: userId })
      .populate("items.product");

    if (!order) {
      return res.json({ success: false, message: "Order not found." });
    }

    if (order.status !== "Delivered") {
      return res.json({ success: false, message: "Only delivered orders can be returned." });
    }

    if (order.status === "Return Requested" || order.status === "Returned") {
      return res.json({ success: false, message: "Return already requested." });
    }

    const fullReason = comments?.trim()
      ? `${reason.trim()} - ${comments.trim()}`
      : reason.trim();

    order.status = "Return Requested";
    order.returnReason = fullReason;
    await order.save();

    for (const item of order.items) {
      const productId = item.product?._id || item.product;
      if (!productId) continue;

      const existingRefund = await Refund.findOne({
        order: order._id,
        product: productId
      });
      if (existingRefund) continue;

      await Refund.create({
        order: order._id,
        user: userId,
        product: productId,
        orderId: order.orderId,
        productName: item.product?.name || "Product",
        productImage: item.product?.images?.[0] || "",
        amount: item.price * item.quantity,
        reason: fullReason,
        status: "Requested"
      });
    }

    return res.json({ success: true });

  } catch (error) {
    console.error("returnOrder error:", error);
    return res.json({ success: false, message: "Something went wrong." });
  }
};
 
const downloadInvoice = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;

    const order = await Order.findOne({ _id: id, user: userId })
      .populate("items.product")
      .populate("address")
      .populate("user");

    if (!order) return res.redirect("/orders");

    const PDFDocument = (await import("pdfkit")).default;
    const doc = new PDFDocument({ margin: 50, size: "A4" });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="ZFocus-Invoice-${order._id}.pdf"`
    );

    doc.pipe(res);

    doc.rect(0, 0, 595, 90).fill("#0a0a0a");

    doc.fillColor("#D4AF37")
      .fontSize(22)
      .font("Helvetica-Bold")
      .text("Z-FOCUS", 50, 30);

    doc.fillColor("#ffffff")
      .fontSize(10)
      .font("Helvetica")
      .text("Premium Camera Equipment", 50, 55);

    doc.fillColor("#000")
      .fontSize(18)
      .font("Helvetica-Bold")
      .text("INVOICE", 50, 110);

    doc.fontSize(10)
      .font("Helvetica")
      .fillColor("#444")
      .text(`Order ID : ${order.orderId}`, 50, 138)
      .text(
        `Date     : ${new Date(order.createdAt).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}`,
        50,
        153
      )
      .text(`Status   : ${order.status}`, 50, 168)
      .text(`Payment  : ${order.paymentMethod.toUpperCase()}`, 50, 183);

    doc.fontSize(11)
      .font("Helvetica-Bold")
      .fillColor("#b8960c")
      .text("Ship To", 350, 138);

    if (order.address) {
      doc.fontSize(10)
        .font("Helvetica")
        .fillColor("#333")
        .text(order.address.fullName, 350, 155)
        .text(order.address.street, 350, 170)
        .text(
          `${order.address.city}, ${order.address.state} – ${order.address.pincode}`,
          350,
          185
        )
        .text(order.address.phone, 350, 200);
    }

    doc.fontSize(11)
      .font("Helvetica-Bold")
      .fillColor("#b8960c")
      .text("Bill To", 50, 210);

    doc.fontSize(10)
      .font("Helvetica")
      .fillColor("#333")
      .text(order.user?.name || "Customer", 50, 225)
      .text(order.user?.email || "", 50, 240);

    const tableTop = 270;

    doc.moveTo(50, tableTop - 5).lineTo(545, tableTop - 5).stroke("#aaa");

    doc.fontSize(10)
      .font("Helvetica-Bold")
      .fillColor("#b8960c")
      .text("Product", 50, tableTop)
      .text("Qty", 360, tableTop, { width: 60, align: "center" })
      .text("Price", 420, tableTop, { width: 70, align: "right" })
      .text("Total", 490, tableTop, { width: 55, align: "right" });

    doc.moveTo(50, tableTop + 18).lineTo(545, tableTop + 18).stroke("#aaa");

    // ===== TABLE ROWS =====
    let y = tableTop + 28;

    for (const item of order.items) {
      const name = item.product?.name || "Product";
      const price = item.price;
      const total = price * item.quantity;

      doc.fontSize(10)
        .font("Helvetica")
        .fillColor("#222")
        .text(name, 50, y, { width: 300 })
        .text(String(item.quantity), 360, y, { width: 60, align: "center" })
        .text(`Rs.${price.toLocaleString("en-IN")}`, 420, y, {
          width: 70,
          align: "right",
        })
        .text(`Rs.${total.toLocaleString("en-IN")}`, 490, y, {
          width: 55,
          align: "right",
        });

      y += 22;
    }

    doc.moveTo(50, y + 5).lineTo(545, y + 5).stroke("#aaa");

    doc.fontSize(10)
      .fillColor("#555")
      .text(`Total Items: ${order.items.length}`, 50, y + 15);

    y += 40;

    doc.fontSize(10)
      .font("Helvetica")
      .fillColor("#333")
      .text("Subtotal", 360, y)
      .text(`Rs.${order.subtotal.toLocaleString("en-IN")}`, 490, y, {
        align: "right",
      });

    y += 18;

    if (order.couponDiscount > 0) {
      doc.text("Coupon Discount", 360, y).text(
        `- Rs.${order.couponDiscount.toLocaleString("en-IN")}`,
        490,
        y,
        { align: "right" }
      );
      y += 18;
    }

    doc.text("GST (18%)", 360, y).text(
      `Rs.${order.gstAmount.toLocaleString("en-IN")}`,
      490,
      y,
      { align: "right" }
    );

    y += 18;

    doc.text("Shipping", 360, y).text(
      order.shippingCost > 0
        ? `Rs.${order.shippingCost.toLocaleString("en-IN")}`
        : "FREE",
      490,
      y,
      { align: "right" }
    );

    y += 22;

    doc.fontSize(12)
      .font("Helvetica-Bold")
      .fillColor("#000")
      .text("Total Amount", 360, y)
      .text(`Rs.${order.totalAmount.toLocaleString("en-IN")}`, 490, y, {
        align: "right",
      });


    doc.fontSize(9)
      .font("Helvetica")
      .fillColor("#888")
      .text("Thank you for shopping with Z-FOCUS.", 50, 750, {
        align: "center",
      })
      .text("support@zfocus.com  |  www.zfocus.com", 50, 763, {
        align: "center",
      });

    doc.end();
  } catch (error) {
    console.error("downloadInvoice error:", error);
    res.redirect("/orders");
  }
};

export {
  getOrderSuccessPage,
  getOrderFailedPage,
  getOrders,
  getOrderDetail,
  cancelOrderItem,
  cancelOrder,
  returnOrder,
  downloadInvoice
};