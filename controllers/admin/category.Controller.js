import Category from "../../models/category.js"
import Products from "../../models/products.js";
import handleError from "../../utils/handleError.js";
import { STATUS_CODES } from "../../utils/statusCodes.js";

export const getCategories = async (req, res) => {
    try {

        const page = parseInt(req.query.page) || 1;
        const limit = 6;
        const skip = (page - 1) * limit;

        const filter = { isDeleted: false };

        const totalCategories = await Category.countDocuments(filter);

        const categories = await Category.find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        for (let cat of categories) {
            const count = await Products.countDocuments({
                category: cat._id,
                isDeleted: false
            });
            cat.productCount = count;
        }

        res.render("admin/categories", {
            categories,
            currentRoute: "/admin/category",
            currentPage: page,
            totalPages: Math.ceil(totalCategories / limit),
            totalCategories
        });

    } catch (error) {

        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "LOAD CATEGORY FAILED"
        })

    }
};

export const getCategoryById = async (req, res) => {
    try {

        const category = await Category.findById(req.params.id);

        if (!category) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                message: "Category not found"
            });
        }

        res.json(category);

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "GET CATEGORY FAILED"
        });
    }
};

export const createCategory = async (req, res) => {
    try {

        const { name, description, shippingCharge, categoryOffer } = req.body;

        if (!name || !name.trim()) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Category name is required"
            });
        }

        if (name.trim().length < 3 || name.trim().length > 50) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Category name must be between 3 and 50 characters"
            });
        }

        if (!description || !description.trim()) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Description is required"
            });
        }

        if (description.trim().length < 10 || description.trim().length > 250) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Description must be between 10 and 250 characters"
            });
        }

        if (
            shippingCharge &&
            (isNaN(shippingCharge) || Number(shippingCharge) < 0)
        ) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Shipping charge must be a valid positive number"
            });
        }

        if (
            categoryOffer &&
            (isNaN(categoryOffer) || Number(categoryOffer) < 0 || Number(categoryOffer) > 99)
        ) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Category offer must be between 0 and 99"
            });
        }

        const existing = await Category.findOne({
            name: name.trim(),
            isDeleted: false
        });

        if (existing) {
            return res.status(STATUS_CODES.CONFLICT).json({
                success: false,
                message: "Category already exists"
            });
        }

        const newCategory = new Category({
            name: name.trim(),
            description: description.trim(),
            shippingCharge: shippingCharge || 0,
            categoryOffer: categoryOffer || 0,
            image: req.file ? req.file.filename : null,
        });

        await newCategory.save();

        res.status(STATUS_CODES.CREATED).json({
            success: true,
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "CREATE CATEGORY FAILED"
        });
    }
};

export const updateCategory = async (req, res) => {
    try {

        const { name, description, shippingCharge, categoryOffer } = req.body;

        if (!name || !name.trim()) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Category name is required"
            });
        }

        if (name.trim().length < 3 || name.trim().length > 50) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Category name must be between 3 and 50 characters"
            });
        }

        if (!description || !description.trim()) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Description is required"
            });
        }

        if (description.trim().length < 10 || description.trim().length > 250) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Description must be between 10 and 250 characters"
            });
        }

        if (
            shippingCharge &&
            (isNaN(shippingCharge) || Number(shippingCharge) < 0)
        ) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Shipping charge must be a valid positive number"
            });
        }

        if (
            categoryOffer &&
            (isNaN(categoryOffer) || Number(categoryOffer) < 0 || Number(categoryOffer) > 99)
        ) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Category offer must be between 0 and 99"
            });
        }

        const existing = await Category.findOne({
            name: name.trim(),
            isDeleted: false,
            _id: { $ne: req.params.id }
        });

        if (existing) {
            return res.status(STATUS_CODES.CONFLICT).json({
                success: false,
                message: "Category name already in use"
            });
        }

        const updateData = {
            name: name.trim(),
            description: description.trim(),
            shippingCharge: shippingCharge || 0,
            categoryOffer: categoryOffer || 0,
        };

        if (req.file) {
            updateData.image = req.file.filename;
        }

        const updated = await Category.findByIdAndUpdate(req.params.id, updateData);

        if (!updated) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: "Category not found"
            });
        }

        res.status(STATUS_CODES.OK).json({
            success: true,
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "UPDATE CATEGORY FAILED"
        });
    }
};

export const toogleCategoryStatus = async (req, res) => {
    try {

        const category = await Category.findById(req.params.id);

        if (!category) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: "Category not found"
            });
        }

        category.isActive = !category.isActive;

        await category.save();

        res.status(STATUS_CODES.OK).json({
            success: true,
            isActive: category.isActive,
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "TOGGLE CATEGORY STATUS FAILED"
        });
    }
};

export const deleteCategory = async (req, res) => {
    try {

        const category = await Category.findByIdAndUpdate(req.params.id, {
            isDeleted: true
        });

        if (!category) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: "Category not found"
            });
        }

        res.status(STATUS_CODES.OK).json({
            success: true
        })

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "DELETE CATEGORY FAILED"
        });
    }
};