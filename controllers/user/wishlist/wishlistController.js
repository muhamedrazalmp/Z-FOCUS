import Cart from "../../../models/cart.js";
import Wishlist from "../../../models/wishlist.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";


const getWishlistPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
    return res.status(STATUS_CODES.UNAUTHORIZED).json({
        success: false,
        message: STATUS_MESSAGES.UNAUTHORIZED
    });
}

     const wishlist = await Wishlist.findOne({ user: userId }).populate({
      path: "items.product",
      populate: { path: "category" }
    });
      
    if (!wishlist || wishlist.items.length === 0 ) {
      return res.status(STATUS_CODES.OK).render("user/home/wishlist", {
        products: [],
        inactiveMessages: []
      });
    }

    let inactiveMessages = [];

    const validProducts = [];

    for(const item of wishlist.items) {
      const product = item.product

      if(!product){continue}

      if (!product.isActive) {
        inactiveMessages.push(`${product.name} is currently inactive`);
        continue;
      }

      if (product.isDeleted) {
        inactiveMessages.push(`${product.name} has been removed`);
        continue;
      }

      if (product.isBlocked) {
        inactiveMessages.push(`${product.name} is blocked by admin`);
        continue;
      }
      const selectedVariant = product.variants.id(item.variant);
      
      if(!selectedVariant) {
        inactiveMessages.push(`${product.name} variant is not available`);
        continue;
      }

      const productObj = product.toObject();

      productObj.selectedVariant = selectedVariant;

      const productOffer = productObj.discount || 0;
      const categoryOffer = productObj.category?.categoryOffer || 0;
      const bestOffer = Math.max(productOffer, categoryOffer);

      productObj.effectiveDiscount = bestOffer;

      const basePrice = selectedVariant.price || 0;
      productObj.originalPrice = basePrice;
      productObj.displayPrice = basePrice - (basePrice * bestOffer / 100);
      productObj.hasOffer = bestOffer > 0;
      productObj.offerPercentage = bestOffer;

      productObj.selectedVariantId = selectedVariant._id.toString();

      validProducts.push(productObj);
    }

    return res.status(STATUS_CODES.OK).render("user/home/wishlist", {
      products: validProducts,
      inactiveMessages
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: null,
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD WISHLIST"
    });
  }
};

const toggleWishlistItem = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const {productId,variantId} = req.params;


    let wishlist = await Wishlist.findOne({ user: userId })

    if (!wishlist) {
      wishlist = new Wishlist({
        user: userId,
        items: [{ product: productId, variant: variantId }]
      });
      await wishlist.save();
      return res.status(STATUS_CODES.OK).json({ success: true, added: true });
    }

    
    const index = wishlist.items.findIndex( 
        item => item.product.toString() === productId && item.variant.toString() === variantId
    )

    if (index > -1) {
      wishlist.items.splice(index, 1);
      await wishlist.save();
      return res.status(STATUS_CODES.OK).json({ success: true, removed: true });
    } else {
      wishlist.items.push({
        product: productId,
        variant: variantId
      });
      await wishlist.save();
      return res.status(STATUS_CODES.OK).json({ success: true, added: true });
    }

  } catch (error) {
    console.log(error);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Error updating wishlist"
    });
  }
};

const clearWishlist = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    await Wishlist.findOneAndUpdate(
      { user: userId },
      { $set: { items: [] } }
    );

    return res.status(STATUS_CODES.OK).json({ success: true });

  } catch (error) {
    console.log(error);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({ success: false });
  }
};

const moveWishlistToCart = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const wishlist = await Wishlist.findOne({ user: userId }).populate("items.product");

      if (!wishlist || wishlist.items.length === 0) {
        return res.status(STATUS_CODES.OK).json({ success: false, message: "Wishlist is empty" });
      }

      let cart = await Cart.findOne({ user: userId }) || new Cart({ user: userId, items: [] });
      let count = 0;
      let inactiveMessages = [];
      const movedItemIds = [];

      for (const item of wishlist.items) {
        const product = item.product;
        if (!product || !product.isActive || product.isDeleted || product.isBlocked) {
          inactiveMessages.push(`${product?.name || "Product"} is currently unavailable`);
          continue;
        }

        const variant = product.variants.id(item.variant);
        if (!variant) {
          inactiveMessages.push(`${product.name} variant is no longer available`);
          continue;
        }
        if (variant.stock <= 0) {
          inactiveMessages.push(`${product.name} (${variant.name}) is out of stock`);
          continue;
        }

        const existingItem = cart.items.find(
          ci => ci.product?.toString() === product._id.toString() &&
                ci.variant?.toString() === variant._id.toString()
        );

        if (existingItem) {
          existingItem.quantity += 1;
        } else {
          cart.items.push({ product: product._id, variant: variant._id, quantity: 1 });
        }

        count++;
        movedItemIds.push(item._id.toString());
      }

      await cart.save();

      wishlist.items = wishlist.items.filter(i => !movedItemIds.includes(i._id.toString()));
      await wishlist.save();

      return res.status(STATUS_CODES.OK).json({ success: true, count, inactiveMessages });

  } catch (error) {
    console.log(error);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({ success: false });
  }
};

export {
  getWishlistPage,
  toggleWishlistItem,
  clearWishlist,
  moveWishlistToCart
};  