import mongoose from "mongoose";
import { STATUS_CODES } from "../../utils/statusCodes.js";
import Product from "../../models/products.js";
import Category from "../../models/category.js";
import Brand from "../../models/brand.js";
import handleError from "../../utils/handleError.js";


export const getProducts = async (req, res) => {
    try {

        const page = parseInt(req.query.page) || 1;
        const limit = 4;
        const skip = (page - 1) * limit;

        const filter = {
            isDeleted: false,
        };

        const totalProducts = await Product.countDocuments(filter);

        const products = await Product.find(filter)
            .populate("category")
            .populate("brand")
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        const categories = await Category.find({ isDeleted: false }).lean();
        const brands = await Brand.find({ isDeleted: false }).lean();

        res.render("admin/products", {
            products,
            categories,
            brands,
            currentPage: page,
            totalPages: Math.ceil(totalProducts / limit),
            currentRoute: "/admin/products"
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "SHOW PRODUCTS FAILED"
        });
    }
};

export const createProduct = async (req, res) => {
    try {
        const {
            name,
            description,
            category,
            brand,
            variantName,
            variantPrice,
            variantStock,
            isFeatured
        } = req.body;

        // ===== Basic required fields =====
        if (!name || !name.trim()) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Product name is required"
            });
        }

        const trimmedName = name.trim();
        if (trimmedName.length < 3 || trimmedName.length > 100) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Product name must be between 3 and 100 characters"
            });
        }

        if (!description || !description.trim()) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Product description is required"
            });
        }

        const trimmedDescription = description.trim();
        if (trimmedDescription.length < 10 || trimmedDescription.length > 2000) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Description must be between 10 and 2000 characters"
            });
        }

        // ===== Category / Brand: valid id + must actually exist =====
        if (!category || !mongoose.Types.ObjectId.isValid(category)) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Please select a valid category"
            });
        }

        if (!brand || !mongoose.Types.ObjectId.isValid(brand)) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Please select a valid brand"
            });
        }

        const [categoryExists, brandExists] = await Promise.all([
            Category.findById(category),
            Brand.findById(brand)
        ]);

        if (!categoryExists) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Selected category does not exist"
            });
        }

        if (!brandExists) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Selected brand does not exist"
            });
        }

        // ===== Duplicate product name (case/whitespace-insensitive) =====
        const duplicateProduct = await Product.findOne({
            name: { $regex: `^${trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: "i" },
            isDeleted: { $ne: true }
        });

        if (duplicateProduct) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "A product with this name already exists"
            });
        }

        // ===== Images =====
        const imagePaths = (req.files || [])
            .filter(file => file.fieldname === "productImages")
            .map(file => file.filename);

        if (imagePaths.length < 3) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Please upload at least 3 images"
            });
        }

        if (imagePaths.length > 6) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "You can upload a maximum of 6 images"
            });
        }

        // ===== Variants =====
        const namesArr = Array.isArray(variantName) ? variantName : [variantName];
        const pricesArr = Array.isArray(variantPrice) ? variantPrice : [variantPrice];
        const stocksArr = Array.isArray(variantStock) ? variantStock : [variantStock];

        if (namesArr.length === 0 || (namesArr.length === 1 && !namesArr[0])) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "At least one variant is required"
            });
        }

        if (namesArr.length !== pricesArr.length || namesArr.length !== stocksArr.length) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Variant details are inconsistent — each variant needs a name, price, and stock"
            });
        }

        const variants = namesArr.map((vName, i) => ({
            name: (vName || "").trim(),
            price: Number(pricesArr[i]),
            stock: Number(stocksArr[i])
        }));

        // Individual field validation per variant
        for (let i = 0; i < variants.length; i++) {
            const v = variants[i];
            const label = v.name || `Variant ${i + 1}`;

            if (!v.name) {
                return res.status(STATUS_CODES.BAD_REQUEST).json({
                    success: false,
                    message: `Variant ${i + 1} name is required`
                });
            }

            if (v.name.length < 1 || v.name.length > 50) {
                return res.status(STATUS_CODES.BAD_REQUEST).json({
                    success: false,
                    message: `Variant "${label}" name must be under 50 characters`
                });
            }

            if (isNaN(v.price) || v.price <= 0) {
                return res.status(STATUS_CODES.BAD_REQUEST).json({
                    success: false,
                    message: `Variant "${label}" must have a valid price greater than 0`
                });
            }

            if (v.price > 10000000) {
                return res.status(STATUS_CODES.BAD_REQUEST).json({
                    success: false,
                    message: `Variant "${label}" price is unrealistically high`
                });
            }

            if (isNaN(v.stock) || !Number.isInteger(v.stock) || v.stock < 0) {
                return res.status(STATUS_CODES.BAD_REQUEST).json({
                    success: false,
                    message: `Variant "${label}" must have a valid whole-number stock (0 or more)`
                });
            }
        }

        // Duplicate variant names within this product (case/whitespace-insensitive)
        const seenNames = new Set();
        for (const v of variants) {
            const key = v.name.toLowerCase();
            if (seenNames.has(key)) {
                return res.status(STATUS_CODES.BAD_REQUEST).json({
                    success: false,
                    message: `Duplicate variant name found: "${v.name}". Each variant must have a unique name.`
                });
            }
            seenNames.add(key);
        }

        // ===== isFeatured: reject garbage instead of silently coercing =====
        let featured = false;
        if (isFeatured !== undefined) {
            if (isFeatured === "true" || isFeatured === true) featured = true;
            else if (isFeatured === "false" || isFeatured === false) featured = false;
            else {
                return res.status(STATUS_CODES.BAD_REQUEST).json({
                    success: false,
                    message: "Invalid value for featured flag"
                });
            }
        }

        const product = new Product({
            name: trimmedName,
            description: trimmedDescription,
            category,
            brand,
            variants,
            images: imagePaths,
            isFeatured: featured
        });

        await product.save();

        res.status(STATUS_CODES.CREATED).json({
            success: true
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "ADD PRODUCT FAILED"
        });
    }
};

export const getEditProduct = async (req, res) => {
    try {

        const product = await Product.findById(req.params.id).populate("category").populate("brand");
        const categories = await Category.find({ isDeleted: false });
        const brands = await Brand.find({ isDeleted: false });

        if (!product) return res.redirect("/admin/products");

        res.render("admin/edit-products", {
            product,
            categories,
            brands,
            currentRoute: "/admin/products"
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "SHOW EDIT PRODUCT FAILED"
        });
    }
};

export const getProduct = async (req,res) => {
    try{

        const product = await Product.findById(req.params.id).populate("category").populate("brand");

        if(!product){
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false
            });
        }

        res.json(product);

    }catch(error){

       handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "GET PRODUCT FAILED"
       }); 

    }
};

export const updateProduct = async (req, res) => {
    try {

        const product = await Product.findById(req.params.id);

        if (!product) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: "Product not Found"
            });
        }

        const {
            name,
            description,
            category,
            brand,
            variantName,
            variantPrice,
            variantStock,
            isFeatured,
            keepImages
        } = req.body;

        if (!name || !description || !category || !brand) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Missing required fields"
            });
        }

        let keptImages = [];
        try {
            keptImages = keepImages ? JSON.parse(keepImages) : [];
        } catch {
            keptImages = [];
        }

        const newImagePaths = (req.files || [])
            .filter(file => file.fieldname === "productImages")
            .map(file => file.filename);

        const allImages = [...keptImages, ...newImagePaths];

        if (allImages.length < 3) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Please keep or add at least 3 images"
            });
        }

        const namesArr = Array.isArray(variantName) ? variantName : [variantName];
        const pricesArr = Array.isArray(variantPrice) ? variantPrice : [variantPrice];
        const stocksArr = Array.isArray(variantStock) ? variantStock : [variantStock];

        const variants = namesArr.map((vName, i) => ({
            name: vName,
            price: Number(pricesArr[i]),
            stock: Number(stocksArr[i])
        }));

        if (!variants.length || variants.some(v => !v.name || isNaN(v.price) || isNaN(v.stock))) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Please provide valid variant details"
            });
        }

        product.name = name;
        product.description = description;
        product.category = category;
        product.brand = brand;
        product.variants = variants;
        product.images = allImages;
        product.isFeatured = isFeatured === "true" || isFeatured === true;

        await product.save();

        res.status(STATUS_CODES.OK).json({
            success: true
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "EDIT PRODUCT FAILED"
        });
    }
};
export const toogleProductStatus = async (req,res) => {
    try{
        
        const product = await Product.findById(req.params.id);

        if(!product){
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false
            });
        }

        product.isBlocked = !product.isBlocked;

        await product.save();

        res.status(STATUS_CODES.OK).json({
            success: true
        })

    }catch(error){
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "TOGGLE PRODUCT STATUS FAILED"
        });
    }
};

export const deleteProduct = async (req,res) => {
    try{

        await Product.findByIdAndDelete(req.params.id);

        res.status(STATUS_CODES.OK).json({
            success: true
        });

    }catch(error){
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "DELETE PRODUCT FAILED"
        });
    }
};

export const getProductOffer = async (req, res) => {
    try {
        const product = await Product.findById(req.params.id);
        
        if (!product) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: "Product not found"
            });
        }

        res.status(STATUS_CODES.OK).json({
            success: true,
            name: product.name,
            offer: product.offer || null
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "GET PRODUCT OFFER FAILED"
        });
    }
};

export const addProductOffer = async (req, res) => {
    try {
        const product = await Product.findById(req.params.id);

        if (!product) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: "Product not found"
            });
        }

        const {
            discountType,
            discountValue,
            startDate,
            endDate,
            minAmount
        } = req.body;

        // Validation
        if (!discountType || !discountValue || !startDate || !endDate) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Missing required offer fields"
            });
        }

        if (discountValue <= 0) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Discount value must be greater than 0"
            });
        }

        if (discountType === 'percentage' && discountValue > 100) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Percentage discount cannot exceed 100%"
            });
        }

        if (discountType === 'fixed' && discountValue > 50000) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Fixed discount cannot exceed ₹50,000"
            });
        }

        const start = new Date(startDate);
        const end = new Date(endDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        if (start < today) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Start date cannot be in the past"
            });
        }

        if (end <= start) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "End date must be after start date"
            });
        }

        if (minAmount && minAmount < 0) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Minimum amount cannot be negative"
            });
        }

        const overlappingOffer = await Product.findOne({
            _id: { $ne: req.params.id },
            'offer.isActive': true,
            'offer.startDate': { $lte: end },
            'offer.endDate': { $gte: start }
        });

        if (overlappingOffer) {
            return res.status(STATUS_CODES.CONFLICT).json({
                success: false,
                message: "Another active offer overlaps with these dates"
            });
        }

        product.offer = {
            discountType,
            discountValue: Number(discountValue),
            startDate: start,
            endDate: end,
            minAmount: Number(minAmount) || 0,
            isActive: true
        };

        await product.save();

        res.status(STATUS_CODES.OK).json({
            success: true,
            message: "Offer added successfully"
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "ADD PRODUCT OFFER FAILED"
        });
    }
};

export const removeProductOffer = async (req, res) => {
    try {
        const product = await Product.findById(req.params.id);

        if (!product) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: "Product not found"
            });
        }

        if (!product.offer) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "No offer exists on this product"
            });
        }

        product.offer = undefined;
        await product.save();

        res.status(STATUS_CODES.OK).json({
            success: true,
            message: "Offer removed successfully"
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "REMOVE PRODUCT OFFER FAILED"
        });
    }
};