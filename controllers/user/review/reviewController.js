import Review from "../../../models/reviewModel.js";
import Product from "../../../models/products.js";
import User from "../../../models/userschema.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";

export const getReviewsPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const page = parseInt(req.query.page) || 1;
    const limit = 8;

    const totalReviews = await Review.countDocuments();

    const reviews = await Review.find()
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    // Average rating
    const allReviews = await Review.find().lean();

    const averageRating =
      totalReviews > 0
        ? (
            allReviews.reduce(
              (sum, r) => sum + r.rating,
              0
            ) / totalReviews
          ).toFixed(1)
        : 0;

    // Rating breakdown
    const ratingBreakdown = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0
    };

    allReviews.forEach(r => {
      ratingBreakdown[r.rating]++;
    });

    // Stats
    const withPhotos = 0;

    const recommendedPercent =
      totalReviews > 0
        ? Math.round(
            (allReviews.filter(
              r => r.rating >= 4
            ).length /
              totalReviews) *
              100
          )
        : 0;

    const products = await Product.find({
      isDeleted: false,
      isActive: true
    })
      .select("name")
      .lean();

    return res
      .status(STATUS_CODES.OK)
      .render("user/home/reviews", {
        reviews,
        totalReviews,
        averageRating,
        ratingBreakdown,
        withPhotos,
        recommendedPercent,
        products,
        currentPage: page,
        totalPages: Math.ceil(
          totalReviews / limit
        ),
        userLoggedIn: !!userId
      });

  } catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

export const createReview = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
      return res
        .status(STATUS_CODES.UNAUTHORIZED)
        .json({
          success: false,
          message:
            "Please login to submit a review"
        });
    }

    const {
      rating,
      title,
      content,
      productId
    } = req.body;

    if (!rating || !title || !content) {
      return res
        .status(STATUS_CODES.BAD_REQUEST)
        .json({
          success: false,
          message:
            "Rating, title and content are required"
        });
    }

    if (rating < 1 || rating > 5) {
      return res
        .status(STATUS_CODES.BAD_REQUEST)
        .json({
          success: false,
          message: "Invalid rating"
        });
    }

    const user = await User.findById(userId);

    if (!user) {
      return res
        .status(STATUS_CODES.NOT_FOUND)
        .json({
          success: false,
          message: "User not found"
        });
    }

    let productName = "";

    if (productId) {
      const product = await Product.findById(
        productId
      ).select("name");

      if (product) {
        productName = product.name;
      }
    }

    await Review.create({
      user: userId,
      userName:
        user.username ||
        user.fullname ||
        "Anonymous",
      product: productId || null,
      productName,
      rating,
      title,
      content
    });

    return res
      .status(STATUS_CODES.OK)
      .json({
        success: true
      });

  } catch (error) {
    handleError(res, error);

    return res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json({
        success: false,
        message: STATUS_MESSAGES.INTERNAL_ERROR
      });
  }
};

export const markReviewHelpful = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;

    if (!userId) {
      return res
        .status(STATUS_CODES.UNAUTHORIZED)
        .json({
          success: false,
          message: "Please login"
        });
    }

    const review = await Review.findById(id);

    if (!review) {
      return res
        .status(STATUS_CODES.NOT_FOUND)
        .json({
          success: false,
          message: "Review not found"
        });
    }

    const alreadyMarked =
      review.helpfulBy.some(
        uid =>
          uid.toString() ===
          userId.toString()
      );

    if (alreadyMarked) {
      return res
        .status(STATUS_CODES.BAD_REQUEST)
        .json({
          success: false,
          message:
            "Already marked as helpful"
        });
    }

    review.helpfulCount += 1;
    review.helpfulBy.push(userId);

    await review.save();

    return res
      .status(STATUS_CODES.OK)
      .json({
        success: true,
        helpfulCount:
          review.helpfulCount
      });

  } catch (error) {
    handleError(res, error);

    return res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json({
        success: false,
        message: STATUS_MESSAGES.INTERNAL_ERROR
      });
  }
};