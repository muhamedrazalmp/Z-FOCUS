import Cart from "../../../models/cart.js";
import Product from "../../../models/products.js";
import Coupon from "../../../models/coupon.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";
import Wishlist from "../../../models/wishlist.js";
import mongoose from "mongoose";


const getCartPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    let userCart = await Cart.findOne({ user: userId })
      .populate({
        path: "items.product",
        populate: { path: "category" }
      })
      .populate("coupon");

    const coupons = await Coupon.find({
      isActive: true,
      expiryDate: { $gt: new Date() }
    }).sort({ createdAt: -1 });

    if (!userCart) {
      return res
        .status(STATUS_CODES.OK)
        .render("user/home/cart", {
          cart: {
            items: [],
            subtotal: 0,
            totalMrp: 0,
            couponDiscount: 0,
            couponCode: null,
            shipping: 0,
            gst: 0,
            grandTotal: 0
          },
          coupons,
          inactiveMessages: []
        });
    }

    const inactiveMessages = [];
    let stockUpdated = false;
    let cartModified = false;

    for (const item of userCart.items) {
      const product = item.product;

      if (!product) {
        inactiveMessages.push(
          "A product was removed from your cart."
        );
        continue;
      }

      if (product.isBlocked) {
        inactiveMessages.push(
          `${product.name} was removed because it was blocked by admin.`
        );
        continue;
      }

      if (product.isDeleted) {
        inactiveMessages.push(
          `${product.name} is no longer available.`
        );
        continue;
      }

      if (!product.isActive) {
        inactiveMessages.push(
          `${product.name} is currently unavailable.`
        );
        continue;
      }

      const variant = product.variants?.find(
        v => v._id.toString() === item.variant.toString()
      );

      if (!variant) {
        inactiveMessages.push(
          `"${product.name}" was removed from your cart because its variant is no longer available.`
        );
        continue;
      }

      if (item.quantity > variant.stock) {
        if (variant.stock > 0) {
          inactiveMessages.push(
            `"${product.name}" quantity was reduced from ${item.quantity} to ${variant.stock} due to limited stock.`
          );

          item.quantity = variant.stock;
          cartModified = true;

        } else {
          inactiveMessages.push(
            `"${product.name}" was removed from your cart as it is now out of stock.`
          );
        }
      }
    }

    if (cartModified) {
      userCart.markModified("items");
      await userCart.save();
    }

    let subtotal = 0;
    let totalMrp = 0;
    let shipping = 0;

    userCart.items = userCart.items.filter(item => {
      const product = item.product;

      if (
        !product ||
        product.isDeleted ||
        product.isBlocked ||
        !product.isActive
      ) {
        return false;
      }

      const variant = product.variants?.find(
        v => v._id.toString() === item.variant.toString()
      );

      if (!variant) return false;

      return variant.stock > 0;
    });

    userCart.items.forEach(item => {
      const category = item.product?.category;

      if (category?.shippingCharge) {
        shipping += category.shippingCharge * item.quantity;
      }
    });

    let productDiscountTotal = 0;

    const items = userCart.items
      .map(item => {
        const product = item.product;

        const variant = product.variants.find(
          v => v._id.toString() === item.variant.toString()
        );

        if (!variant) return null;

        const originalPrice = variant.price || 0;
        const mrp = variant.mrp || originalPrice;

        let productOffer = 0;

        if (product.offer?.isActive) {
          const now = new Date();

          const offerValid =
            new Date(product.offer.startDate) <= now &&
            new Date(product.offer.endDate) >= now &&
            product.offer.discountValue > 0;

          if (
            offerValid &&
            product.offer.discountType === "percentage"
          ) {
            productOffer = product.offer.discountValue;
          }

        } else {
          productOffer = product.discount || 0;
        }

        const categoryOffer =
          product.category?.categoryOffer || 0;

        const bestOffer = Math.max(
          productOffer,
          categoryOffer
        );

        const price =
          bestOffer > 0
            ? Math.round(
                originalPrice -
                (originalPrice * bestOffer) / 100
              )
            : originalPrice;

        const savedAmount =
          originalPrice - price;

        productDiscountTotal +=
          savedAmount * item.quantity;

        const image = product.images?.length
          ? product.images[0]
          : "no-image.png";

        subtotal += price * item.quantity;
        totalMrp += mrp * item.quantity;

        return {
          id: product._id,
          variantId: variant._id,
          name: product.name,
          price,
          mrp,
          originalPrice,
          image,
          quantity: item.quantity,
          variant: variant.name,
          stock: variant.stock,
          offer: bestOffer
        };
      })
      .filter(Boolean);

    let couponDiscount = 0;
    let couponCode = null;

    if (
      userCart.coupon &&
      userCart.coupon.isActive &&
      new Date(userCart.coupon.expiryDate) >
        new Date()
    ) {
      const coupon = userCart.coupon;

      if (subtotal >= coupon.minPurchase) {

        if (coupon.discountType === "percentage") {
          couponDiscount =
            (subtotal * coupon.discountValue) / 100;

          if (coupon.maxDiscount) {
            couponDiscount = Math.min(
              couponDiscount,
              coupon.maxDiscount
            );
          }

        } else {
          couponDiscount =
            coupon.discountValue;
        }

        couponDiscount = Math.min(
          couponDiscount,
          subtotal
        );

        couponCode = coupon.code;

      } else {
        userCart.coupon = null;
        userCart.couponCode = null;
        userCart.couponDiscount = 0;

        await userCart.save();
      }
    }

    userCart.couponDiscount = couponDiscount;

    await userCart.save();

    const taxableAmount =
      subtotal - couponDiscount;

    const gst = taxableAmount * 0.18;

    const grandTotal =
      taxableAmount + gst + shipping;

    return res
      .status(STATUS_CODES.OK)
      .render("user/home/cart", {
        cart: {
          items,
          subtotal,
          totalMrp,
          couponDiscount,
          couponCode,
          shipping,
          gst,
          grandTotal,
          productDiscountTotal
        },
        coupons,
        inactiveMessages
      });

  } catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const addCartItem = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const productId = req.params.productId;
    const quantity = parseInt(req.body?.quantity) || 1;
    let variantId = req.body?.variantId;
 
    const MAX_LIMIT = 2;
 
    if (!userId) {
      return res.status(STATUS_CODES.UNAUTHORIZED).json({
        success: false,
        message: "Please login to add items to cart",
        redirect: "/login"
      });
    }
 
    const product = await Product.findById(productId);
 
    if (!product) {
      return res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Product not found"
      });
    }
 
    if (product.isBlocked || !product.isActive) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Product is currently unavailable"
      });
    }
 
    let selectedVariant;
 
    if (variantId) {
      selectedVariant = product.variants.find(
        v => v._id.toString() === variantId
      );
    } else {
      selectedVariant = product.variants.find(
        v => v.stock > 0
      );
 
      if (selectedVariant) {
        variantId = selectedVariant._id.toString();
      }
    }
 
    if (!selectedVariant) {
      return res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Variant not found or out of stock"
      });
    }
 
    const stock = selectedVariant.stock;
 
    if (stock <= 0) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "This variant is out of stock"
      });
    }
 
    if (quantity > stock) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: `Only ${stock} items available in stock`
      });
    }
 
    if (quantity > MAX_LIMIT) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: `Maximum ${MAX_LIMIT} units allowed per product`
      });
    }
 
    let userCart = await Cart.findOne({
      user: userId
    });
 
    if (!userCart) {
      userCart = new Cart({
        user: userId,
        items: [
          {
            product: productId,
            variant: variantId,
            quantity
          }
        ]
      });
 
    } else {
      const existingItemIndex =
        userCart.items.findIndex(
          item =>
            item.product &&
            item.product.toString() === productId &&
            item.variant &&
            item.variant.toString() === variantId
        );
 
      if (existingItemIndex !== -1) {
        const currentQty =
          userCart.items[existingItemIndex].quantity;
 
        const newQty =
          currentQty + quantity;
 
        if (newQty > MAX_LIMIT) {
          return res.status(STATUS_CODES.BAD_REQUEST).json({
            success: false,
            message: `You can only buy ${MAX_LIMIT} units of this product`
          });
        }
 
        if (newQty > stock) {
          return res.status(STATUS_CODES.BAD_REQUEST).json({
            success: false,
            message: `Only ${stock} items available in stock`
          });
        }
 
        userCart.items[
          existingItemIndex
        ].quantity = newQty;
 
      } else {
        userCart.items.push({
          product: productId,
          variant: variantId,
          quantity
        });
      }
    }
 
    await userCart.save();
 
    await Wishlist.findOneAndUpdate(
      { user: userId },
      {
        $pull: { items: { product: new mongoose.Types.ObjectId(productId), ...(variantId && { variant: new mongoose.Types.ObjectId(variantId) }) } }
      }
    );
 
    return res.status(STATUS_CODES.OK).json({
      success: true,
      message: STATUS_MESSAGES.ITEM_ADDED,
      cartCount: userCart.items.length
    });
 
  } catch (error) {
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Failed to add product to cart. Please try again."
    });
  }
};
 
const removeCartItem = async (req, res) => {
  try {
    const { productId } = req.params;
    const { variantId } = req.query;
 
    const userId = req.session.user?.id || req.user?._id;
 
    await Cart.findOneAndUpdate(
      { user: userId },
      {
        $pull: {
          items: {
            product: new mongoose.Types.ObjectId(productId),
            variant: new mongoose.Types.ObjectId(variantId)
          }
        }
      }
    );
 
    return res.status(STATUS_CODES.OK).json({
      success: true
    });
 
  } catch (error) {
    // FIX: same double-send bug removed. Matches original's 500 JSON response.
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Internal server error"
    });
  }
};
 
 
const updateCartItemQuantity = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
 
    const { productId, variantId, change } = req.body;
 
    const cart = await Cart.findOne({
      user: userId
    });
 
    if (!cart) {
      return res.status(STATUS_CODES.NOT_FOUND).json({
        success: false
      });
    }
 
    const item = cart.items.find(
      i =>
        i.product.toString() === productId &&
        i.variant.toString() === variantId
    );
 
    if (!item) {
      return res.status(STATUS_CODES.NOT_FOUND).json({
        success: false
      });
    }
 
    const product = await Product.findById(productId);
 
    const variant = product.variants.find(
      v => v._id.toString() === item.variant.toString()
    );
 
    if (!variant) {
      return res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Variant not found"
      });
    }
 
    const stock = variant.stock;
 
    const MAX_LIMIT = 2;
 
    // apply change
    const newQty =
      item.quantity + Number(change);
 
    // minimum 1
    if (newQty < 1) {
      item.quantity = 1;
    }
 
    // max limit
    else if (newQty > MAX_LIMIT) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: `You can only purchase ${MAX_LIMIT} units of this product`
      });
    }
 
    // stock check
    else if (newQty > stock) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: `Only ${stock} items available`
      });
    }
 
    else {
      item.quantity = newQty;
    }
 
    await cart.save();
 
    return res.status(STATUS_CODES.OK).json({
      success: true,
      quantity: item.quantity
    });
 
  } catch (error) {
    // FIX: same double-send bug removed. Original had NO status code set
    // here at all (res.json defaults to 200) -- preserved that exactly.
    return res.status(STATUS_CODES.OK).json({
      success: false
    });
  }
};

const getNavbarCounts = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const cart = await Cart.findOne({ user: userId });
    const wishlist = await Wishlist.findOne({ user: userId });

    res.json({
      cartCount: cart?.items.length || 0,
      wishlistCount: wishlist?.items.length || 0
    });
  } catch (error) {
    console.log("Navbar count error:", error);
    res.json({ cartCount: 0, wishlistCount: 0 });
  }
};

export {
  getCartPage,
  addCartItem,
  removeCartItem,
  updateCartItemQuantity,
  getNavbarCounts
};