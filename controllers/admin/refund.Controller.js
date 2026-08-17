import Refund from "../../models/refundModel.js";
import { STATUS_CODES } from "../../utils/statusCodes.js";
import Order from "../../models/Order.js";
import Wallet from "../../models/walletModel.js";
import Product from "../../models/products.js";
import handleError from "../../utils/handleError.js";

export const getRefunds = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 5; 
    const skip = (page - 1) * limit;

    const totalRefunds = await Refund.countDocuments();

    const requests = await Refund.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const stats = {
        pendingRefunds: await Refund.countDocuments({
            status: 'Requested'
        }),

        approvedRefunds: await Refund.countDocuments({
            status: 'Approved'
        }),

        totalRefunded: (
            await Refund.find({
            status: 'Refunded'
            })
        ).reduce((sum, r) => sum + r.amount, 0)
    };

    res.render("admin/refunds", {
      requests,
      stats,
      currentRoute: "/admin/refunds",
      currentPage: page,
      totalPages: Math.ceil(totalRefunds / limit),
      totalRefunds: totalRefunds,
      limit: limit
    });

  } catch (err) {
    console.error(err);
    handleError(res, err, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "GET REFUNDS PAGE FAILED"
    });
  }
};

export const getRefundsApi = async (req, res) => {
  try {

    const refunds = await Refund.find()
      .sort({ createdAt: -1 })
      .populate("user", "name email");

    res.json(refunds);

  } catch (error) {

    handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "GET REFUNDS FAILED"
    });

  }
};


export const updateRefundStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    const VALID_STATUSES = ["Requested", "Approved", "Refunded", "Rejected"];
    if (!VALID_STATUSES.includes(status)) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid status value"
      });
    }

    const refund = await Refund.findById(id);

    if (!refund) {
      return res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Refund not found"
      });
    }


    if (refund.status === "Refunded" && status === "Refunded") {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "This refund has already been paid out"
      });
    }

    const previousStatus = refund.status;

    refund.status = status;         
    refund.adminNotes = notes;
    await refund.save();

    if (status === "Refunded" && previousStatus !== "Refunded") {
      const order = await Order.findById(refund.order);

      if (order) {
        
        const wallet = await Wallet.findOneAndUpdate(
          { user: refund.user },
          { $inc: { balance: refund.amount } },
          { new: true, upsert: true }
        );

        wallet.transactions.push({
          type: "credit",
          amount: refund.amount,
          description: `Refund for returned item in order #${refund.orderId}`,
          orderId: order._id,
          balanceAfter: wallet.balance
        });
        await wallet.save();

        
        const orderItem = order.items.find(
          i => i.product.toString() === refund.product.toString()
        );
        if (orderItem) {
          await Product.findOneAndUpdate(
            { _id: orderItem.product, "variants._id": orderItem.variantId },
            { $inc: { "variants.$.stock": orderItem.quantity } }
          );
        }

      
        order.status = "Returned";
        await order.save();
      }
    }

    if (status === "Rejected" && order?.status !== "Rejected") {
      const order = await Order.findById(refund.order);
      if (order) {
        order.status = "Delivered";
        await order.save();
      }
    }

    return res.status(STATUS_CODES.OK).json({
      success: true
    });

  } catch (error) {
    handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "UPDATE REFUND STATUS FAILED"
    });
  }
};