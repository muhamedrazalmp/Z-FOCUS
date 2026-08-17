import mongoose from "mongoose";
import Product from "../../../models/products.js";
import Category from "../../../models/category.js";
import User from "../../../models/userschema.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";

export const getHomePage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
      return res.redirect("/login");
    }

    const user = await User.findById(userId);

    if (!user) {
      return res.status(STATUS_CODES.NOT_FOUND).render("user/error/pageNotfound", {
        message: STATUS_MESSAGES.NOT_FOUND
      });
    }

    if (user.isBlocked) {
      delete req.session.user;
      res.clearCookie("connect.sid");
      return res.redirect("/login");
    }

    return res.status(STATUS_CODES.OK).render("user/home/land", {
      user,
      username: user.username || user.fullname,
      email: user.email,
      isLoggedIn: true
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD HOME PAGE"
    });
  }
};


export const getCollectionPage = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 12;
    const { category } = req.query;

    let query = {
      isDeleted: false,
      isActive: true
    };

    if (category && category !== "all") {
      query.category = new mongoose.Types.ObjectId(category);
    }

    const totalProducts = await Product.countDocuments(query);
    const totalPages = Math.ceil(totalProducts / limit);

    const products = await Product.find(query)
      .populate("category")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const transformedProducts = products.map((product) => {
      const firstVariant = product.variants?.[0] || null;
      const discountPercent =
        firstVariant &&
        firstVariant.mrp &&
        firstVariant.mrp > firstVariant.price
          ? Math.round(
              ((firstVariant.mrp - firstVariant.price) / firstVariant.mrp) * 100
            )
          : 0;

      return {
        ...product,
        salePrice: firstVariant?.price || 0,
        regularPrice: firstVariant?.mrp || firstVariant?.price || 0,
        discountPercent,
        stock: firstVariant?.stock || 0,
        inStock: (firstVariant?.stock || 0) > 0,
        primaryImage: product.images?.[0] || "product-placeholder.png"
      };
    });

    const categories = await Category.find({
      isDeleted: false,
      isActive: true
    })
      .sort({ name: 1 })
      .lean();

    return res.status(STATUS_CODES.OK).render("user/home/collection", {
      products: transformedProducts,
      categories,
      currentPage: page,
      totalPages,
      totalProducts,
      selectedCategory: category || "all"
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/collection",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD COLLECTION"
    });
  }
};


