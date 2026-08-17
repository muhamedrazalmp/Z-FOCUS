import Coupon from "../../models/coupon.js";
import handleError from "../../utils/handleError.js";
import { STATUS_CODES } from "../../utils/statusCodes.js";

export const getCoupon = async (req, res) => {
  try {

    const page = parseInt(req.query.page) || 1;
    const limit = 3;
    const skip = (page - 1) * limit;

    const totalCoupons = await Coupon.countDocuments();

    const coupons = await Coupon.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    
    const activeCoupons = await Coupon.countDocuments({
      expiryDate: { $gt: new Date() }
    });

    const totalDiscountGiven = 0; 

    res.render('admin/coupons', {
      coupons,
      stats: { totalDiscountGiven },
      currentRoute: "/admin/coupons",
      currentPage: page,
      totalPages: Math.ceil(totalCoupons / limit),
      totalCoupons: totalCoupons,
      activeCoupons: activeCoupons,
      limit: limit
    });

  } catch (error) {

    handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "GET COUPONS PAGE FAILED"
    });

  }
};

export const createCoupon = async (req, res) => {
  try {

    const {
      code,
      discountType,
      discountValue,
      minPurchase,
      expiryDate
    } = req.body;

    const existing = await Coupon.findOne({
      code: code.toUpperCase()
    });

    if (existing) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: 'Coupon already exists'
      });
    }

    const newCoupon = new Coupon({
      code,
      discountType,
      discountValue,
      minPurchase,
      expiryDate,
      description:
        `${discountValue}${discountType === 'percentage' ? '%' : '₹'} OFF`
    });

    await newCoupon.save();

    res.status(STATUS_CODES.CREATED).json({
      success: true
    });

  } catch (error) {

    handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "ADD COUPON FAILED"
    });

  }
};

export const updateCoupon = async (req, res) => {
  try {

    const { id } = req.params;

    const {
      code,
      discountType,
      discountValue,
      minPurchase,
      expiryDate
    } = req.body;

    await Coupon.findByIdAndUpdate(id, {

      code,
      discountType,
      discountValue,
      minPurchase,
      expiryDate,

      description:
        `${discountValue}${discountType === 'percentage' ? '%' : '₹'} OFF`

    });

    res.status(STATUS_CODES.OK).json({
      success: true
    });

  } catch (error) {

    handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "UPDATE COUPON FAILED"
    });

  }
};

export const deleteCoupon = async (req, res) => {
  try {

    const { id } = req.params;

    await Coupon.findByIdAndDelete(id);

    res.status(STATUS_CODES.OK).json({
      success: true
    });

  } catch (error) {

    handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "DELETE COUPON FAILED"
    });

  }
};