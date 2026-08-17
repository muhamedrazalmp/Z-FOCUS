import Product from "../../../models/products.js";
import Wishlist from "../../../models/wishlist.js";
import { STATUS_CODES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";

const getProductDetails = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const productId = req.params.id;

    const product = await Product.findOne({
      _id: productId,
      isDeleted: false,
      isActive: true,
      isBlocked: false
    }).populate("category")
      .lean();

    if (!product) {
      return res.redirect("/shop");
    }

    if (product.reviews && product.reviews.length > 0) {
      const populatedProduct = await Product.populate(product, {
        path: "reviews.user",
        model: "User"
      });
      product.reviews = populatedProduct.reviews;
    }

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
    
    product.effectiveDiscount = bestOffer;

    if (bestOffer > 0) {
      product.variants = product.variants.map(variant => ({
        ...variant,
        discountedPrice: variant.price - (variant.price * bestOffer / 100)
      }));
    }

    let isWishlisted = false;
    if (userId) {
      const wishlist = await Wishlist.findOne({ user: userId });
      isWishlisted = wishlist?.products?.some(p => p.toString() === productId) || false;
    }

    // Guard: category may be null if it was deleted after this product was created
    const relatedProducts = product.category
      ? await Product.find({
          category: product.category._id,
          _id: { $ne: product._id },
          isDeleted: false,
          isActive: true
        }).limit(4).lean()
      : [];

      const wishlistDoc = await Wishlist.findOne({ user: userId });
      const wishlistedVariantIds = wishlistDoc
        ? wishlistDoc.items
            .filter(i => i.product.toString() === product._id.toString())
            .map(i => i.variant.toString())
        : [];


    return res.status(STATUS_CODES.OK).render("user/home/product-details", {
      product,
      relatedProducts,
      isWishlisted,
      wishlistedVariantIds,
      user: req.session.user || null
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: null,
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD PRODUCT DETAILS"
    });
  }
};

export { getProductDetails };