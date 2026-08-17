import Category from "../../../models/category.js";
import Product from "../../../models/products.js";
import { STATUS_CODES , STATUS_MESSAGES} from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";
import Brand from "../../../models/brand.js";

const getShopPage = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 4;
    const skip = (page - 1) * limit;

    const categories = await Category.find({ isDeleted: false });
    const brands = await Brand.find({ isDeleted: false, isActive: true });

    const totalProducts = await Product.countDocuments({
      isDeleted: false,
      isActive: true,
    });

    const products = await Product.find({
      isDeleted: false,
      isActive: true,
    })
      .populate("category")
      .populate("brand")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const transformedProducts = products.map(product => {
      const firstVariant = product.variants && product.variants.length > 0 ? product.variants[0] : null;
      const productPrice = firstVariant ? firstVariant.price : 0;

      let productOffer = 0;
      if (product.offer?.isActive) {
        const now = new Date();
        const offerValid =
          product.offer.startDate <= now && product.offer.endDate >= now && product.offer.discountValue > 0;

        if (offerValid && product.offer.discountType === 'percentage') {
          productOffer = product.offer.discountValue;
        }
      } else {
        productOffer = product.discount || 0;
      }
      const categoryOffer = product.category?.categoryOffer || 0;
      const bestOffer = Math.max(productOffer, categoryOffer);

      const discountedPrice =
        bestOffer > 0
          ? productPrice - (productPrice * bestOffer) / 100
          : productPrice;

      return {
        ...product.toObject(),
        salePrice: discountedPrice,
        regularPrice: productPrice,
        offerPercentage: bestOffer,
        offerPrice: bestOffer > 0,
        defaultVariantId: firstVariant ? firstVariant._id : null
      };
    });

    const totalPages = Math.ceil(totalProducts / limit);

    return res.status(STATUS_CODES.OK).render("user/home/shop", {
      products: transformedProducts,
      categories,
      brands,
      selectedCategories: [],
      selectedBrands: [],
      selectedPrices: [],
      selectedSort: null,
      searchQuery: "",
      currentPage: page,
      totalPages,
      totalProducts
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: null,
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD SHOP PAGE"
    });
  }
};

const getFilteredProducts = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 4;

    const { sort, category, brand, price, search } = req.query;

    const categories = await Category.find({ isDeleted: false });
    const brands = await Brand.find({ isDeleted: false, isActive: true });

    let query = {
      isDeleted: false,
      isActive: true
    };

    if (search && search.trim() !== "") {
      query.name = {
        $regex: search.trim(),
        $options: "i"
      };
    }

    let products = await Product.find(query)
      .populate("category")
      .populate("brand");

    if (category) {
      const catArray = Array.isArray(category) ? category : [category];
      products = products.filter(p =>
        catArray.includes(p.category?._id?.toString())
      );
    }

    if (brand) {
      const brandArray = Array.isArray(brand) ? brand : [brand];
      products = products.filter(p =>
        brandArray.includes(p.brand?._id?.toString())
      );
    }

    if (price) {
      const priceArray = Array.isArray(price) ? price : [price];

      products = products.filter(p => {
        const productPrice = p.variants?.[0]?.price || 0;

        return priceArray.some(range => {
          if (range === "0-5,000") return productPrice <= 5000;
          if (range === "5,001-10,000") return productPrice >= 5001 && productPrice <= 10000;
          if (range === "10,001-15,000") return productPrice >= 10001 && productPrice <= 15000;
          if (range === "15,001-20,000") return productPrice >= 15001 && productPrice <= 20000;
          if (range === "20,001-25,000") return productPrice >= 20001 && productPrice <= 25000;
          return false;
        });
      });
    }

    const getPrice = (p) => p.variants?.[0]?.price || 0;
    const getBrandName = (p) => p.brand?.name || "";

    if (sort === "priceLowHigh") products.sort((a, b) => getPrice(a) - getPrice(b));
    if (sort === "priceHighLow") products.sort((a, b) => getPrice(b) - getPrice(a));
    if (sort === "aToZ") products.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "zToA") products.sort((a, b) => b.name.localeCompare(a.name));
    if (sort === "newest") products.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    if (sort === "brandAtoZ") products.sort((a, b) => getBrandName(a).localeCompare(getBrandName(b)));
    if (sort === "brandZtoA") products.sort((a, b) => getBrandName(b).localeCompare(getBrandName(a)));

    const selectedCategories = category ? (Array.isArray(category) ? category : [category]) : [];
    const selectedBrands = brand ? (Array.isArray(brand) ? brand : [brand]) : [];
    const selectedPrices = price ? (Array.isArray(price) ? price : [price]) : [];

    const totalProducts = products.length;
    const totalPages = Math.ceil(totalProducts / limit);

    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const paginatedProducts = products.slice(startIndex, endIndex);

    const transformedProducts = paginatedProducts.map(product => {
      const firstVariant = product.variants?.[0] || null;
      const productPrice = firstVariant ? firstVariant.price : 0;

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

      const discountedPrice = bestOffer > 0
        ? productPrice - (productPrice * bestOffer) / 100
        : productPrice;

      return {
        ...product.toObject(),
        salePrice: discountedPrice,
        regularPrice: productPrice,
        offerPercentage: bestOffer,
        offerPrice: bestOffer > 0
      };
    });

    return res.status(STATUS_CODES.OK).render("user/home/shop", {
      products: transformedProducts,
      categories,
      brands,
      selectedCategories,
      selectedBrands,
      selectedPrices,
      selectedSort: sort || null,
      searchQuery: search || "",
      currentPage: page,
      totalPages,
      totalProducts
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: null,
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO FILTER PRODUCTS"
    });
  }
};

export { getShopPage, getFilteredProducts };