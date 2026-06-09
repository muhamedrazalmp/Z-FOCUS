import User from '../../models/userschema.js';
import Product from '../../models/products.js';
import Category from '../../models/category.js';
import Order from '../../models/Order.js';
import Refund from '../../models/refundModel.js';
import Coupon from '../../models/coupon.js';
import bcrypt from 'bcrypt';
import path from 'path';
import fs from 'fs';
import sharp from 'sharp';
import { creditWallet } from '../user/userController.js';

export const showLoginPage = (req,res) => {
  try{
    console.log('welcome admin')
    res.render('admin/login');
  }catch(error){
    res.render('user/error/pageNotFound');
  }
}

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Admin login
    if (
      email === process.env.ADMIN_EMAIL &&
      password === process.env.ADMIN_PASSWORD
    ) {
      req.session.isAdmin = true;
      return res.redirect('/admin/dashboard');
    }

    req.flash('error', 'Incorrect Email or Password');
    return res.redirect('/admin');
  } catch (error) {
    console.error('Admin login error:', error);
    res.status(500).render('user/error/pageNotFound');
  }
};


export const showCustomers = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 5;
    const skip = (page - 1) * limit;

    const totalCustomers = await User.countDocuments({ role: 'user' });

    const customers = await User.find({ role: 'user' })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    // 🔥 Aggregate orders by user
    const orderData = await Order.aggregate([
      {
        $match: {
          user: { $in: customers.map(c => c._id) }
        }
      },
      {
        $group: {
          _id: "$user",
          orderCount: { $sum: 1 },
          totalSpent: { $sum: "$totalAmount" }
        }
      }
    ]);

    // Convert to map for easy lookup
    const orderMap = {};
    orderData.forEach(o => {
      orderMap[o._id.toString()] = {
        orderCount: o.orderCount,
        totalSpent: o.totalSpent
      };
    });

    // Attach order data to users
    const formattedCustomers = customers.map(user => {
      const data = orderMap[user._id.toString()] || {};

      return {
        _id: user._id,
        name: user.fullname || user.username,
        email: user.email,
        isBlocked: user.isBlocked,
        orderCount: data.orderCount || 0,
        totalSpent: data.totalSpent || 0,
        createdAt: user.createdAt
      };
    });

    const totalPages = Math.ceil(totalCustomers / limit);

    res.render('admin/customers', {
      customers: formattedCustomers,
      currentPage: page,
      totalPages,
      currentRoute: req.path
    });

  } catch (error) {
    console.error('Error loading customers:', error);
    res.status(500).send('Server Error');
  }
};

export const toggleBlockCustomer = async (req, res) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false });
    }

    

   if(user.isBlocked) {
    user.isBlocked = false;
   }else{
    user.isBlocked = true;
    req.session.user = null;
   }
    await user.save();


    res.json({
      success: true,
      isBlocked: user.isBlocked
    });
  } catch (error) {
    console.error('Toggle block error:', error);
    res.status(500).json({ success: false });
  }
};


export const deleteCustomer = async (req, res) => {
  try {
    const { id } = req.params;

    await User.findByIdAndDelete(id);

    res.status(200).json({ success: true });
  } catch (error) {
    console.error('Delete customer error:', error);
    res.status(500).json({ success: false });
  }
};


export const loadCategory = async (req, res) => {
  try {
    const categories = await Category.find({ isDeleted: false })
    .sort({ createdAt: -1 })
    .lean();

    for (let cat of categories) {
      const count = await Product.countDocuments({
        category: cat._id,
        isDeleted: false
      });
      cat.productCount = count;
    }

    res.render("admin/categories",{
        categories ,
        currentRoute: '/admin/categories'
    });
  } catch (error) {
    console.log("Load Category Error:", error);
    res.status(500).send("Server Error");
  }
};

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sanitizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseNonNegativeNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function validateCategoryInput({ name, description, shippingCharge, categoryOffer }) {
  if (!name) {
    return "Category name is required.";
  }

  if (name.length < 3 || name.length > 50) {
    return "Category name must be between 3 and 50 characters.";
  }

  if (!/^[A-Za-z0-9\s&\-]+$/.test(name)) {
    return "Category name contains invalid characters.";
  }

  if (/^\d+$/.test(name)) {
    return "Category name cannot contain only numbers.";
  }

  if (description.length > 250) {
    return "Description must be 250 characters or less.";
  }

  if (Number.isNaN(shippingCharge) || shippingCharge < 0) {
    return "Shipping charge must be a valid non-negative number.";
  }

  if (Number.isNaN(categoryOffer) || categoryOffer < 0 || categoryOffer > 99) {
    return "Category offer must be a number between 0 and 99.";
  }

  return null;
}

export const getCategory = async (req, res) => {
  try {
    const category = await Category.findById(req.params.id);

    if (!category) {
      return res.status(404).json({ message: "Category not found" });
    }

    res.json(category);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Server error" });
  }
};

export const createCategory = async (req, res) => {
  try {
    const name = sanitizeString(req.body.name);
    const description = sanitizeString(req.body.description);
    const shippingCharge = parseNonNegativeNumber(req.body.shippingCharge);
    const categoryOffer = parseNonNegativeNumber(req.body.categoryOffer);

    const validationError = validateCategoryInput({
      name,
      description,
      shippingCharge,
      categoryOffer
    });

    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }

    const existing = await Category.findOne({
      name: { $regex: `^${escapeRegex(name)}$`, $options: "i" }
    });

    if (existing) {
      return res.status(409).json({ success: false, message: "Category already exists." });
    }

    const newCategory = new Category({
      name,
      description,
      shippingCharge,
      categoryOffer,
      image: req.file ? req.file.filename : null
    });

    await newCategory.save();

    res.json({ success: true });
  } catch (error) {
    console.log(error);
    res.status(500).json({ success: false, message: "Error creating category." });
  }
};

export const updateCategory = async (req, res) => {
  try {
    const name = sanitizeString(req.body.name);
    const description = sanitizeString(req.body.description);
    const shippingCharge = parseNonNegativeNumber(req.body.shippingCharge);
    const categoryOffer = parseNonNegativeNumber(req.body.categoryOffer);

    const validationError = validateCategoryInput({
      name,
      description,
      shippingCharge,
      categoryOffer
    });

    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }

    const existing = await Category.findOne({
      _id: { $ne: req.params.id },
      name: { $regex: `^${escapeRegex(name)}$`, $options: "i" }
    });

    if (existing) {
      return res.status(409).json({ success: false, message: "Category name is already in use." });
    }

    const updateData = {
      name,
      description,
      shippingCharge,
      categoryOffer
    };

    if (req.file) {
      updateData.image = req.file.filename;
    }

    await Category.findByIdAndUpdate(req.params.id, updateData);

    res.json({ success: true });
  } catch (error) {
    console.log(error);
    res.status(500).json({ success: false, message: "Error updating category." });
  }
};

export const toggleCategoryStatus = async (req, res) => {
  try {
    const category = await Category.findById(req.params.id);

    category.isActive = !category.isActive;
    await category.save();

    res.json({
      success: true,
      isActive: category.isActive
    });
  } catch (error) {
    console.log(error);
    res.json({ success: false });
  }
};



export const deleteCategory = async (req, res) => {
  try {
    await Category.findByIdAndUpdate(req.params.id, {
      isDeleted: true
    });

    res.json({ success: true });
  } catch (error) {
    console.log(error);
    res.json({ success: false });
  }
};


export const showProducts = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 6;
    const skip = (page - 1) * limit;

    const totalProducts = await Product.countDocuments({ isDeleted: false });

    const products = await Product.find({ isDeleted: false })
      .populate("category")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const categories = await Category.find({ isDeleted: false }).lean();

    res.render("admin/products", {
      products,
      categories,
      currentPage: page,
      totalPages: Math.ceil(totalProducts / limit),
      currentRoute: "/admin/products"   
    });

  } catch (error) {
    console.error(error);
    res.status(500).send("Server Error");
  }
};

export const getAddProduct = async (req, res) => {
  try {
    const categories = await Category.find({ isDeleted: false });
    res.render('admin/add-product', { 
      categories,
      currentRoute: '/admin/add-product'  
    });
  } catch (error) {
    console.error('Error loading add product page:', error);
    res.status(500).send('Server Error');
  }
};
 
export const addProduct = async (req, res) => {
  try {
    const {
      name,
      description,
      category,
      variantName,
      variantPrice,
      variantStock,
      isFeatured
    } = req.body;
 
    // ===== BASIC VALIDATION =====
    if (!name?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Product name is required"
      });
    }

    if (name.trim().length < 3 || name.trim().length > 100) {
      return res.status(400).json({
        success: false,
        message: "Product name must be between 3 and 100 characters"
      });
    }

    if (!description?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Description is required"
      });
    }

    if (description.trim().length < 10) {
      return res.status(400).json({
        success: false,
        message: "Description must be at least 10 characters"
      });
    }

    if (!category) {
      return res.status(400).json({
        success: false,
        message: "Category is required"
      });
    }

    const categoryExists = await Category.findById(category);

    if (!categoryExists) {
      return res.status(400).json({
        success: false,
        message: "Selected category does not exist"
      });
    }

    const existingProduct = await Product.findOne({
      name: { $regex: `^${name.trim()}$`, $options: "i" },
      isDeleted: false
    });

    if (existingProduct) {
      return res.status(400).json({
        success: false,
        message: "Product already exists"
      });
    }
 
    // ===== HANDLE VARIANTS =====
      const variants = [];

        if (!variantName || !variantPrice || !variantStock) {
          return res.status(400).json({
            success: false,
            message: "At least one variant is required"
          });
        }

        const names = Array.isArray(variantName) ? variantName : [variantName];
        const prices = Array.isArray(variantPrice) ? variantPrice : [variantPrice];
        const stocks = Array.isArray(variantStock) ? variantStock : [variantStock];

        const variantSet = new Set();

        for (let i = 0; i < names.length; i++) {

      const variant = names[i]?.trim();

      if (!variant) {
        return res.status(400).json({
          success: false,
          message: "Variant name is required"
        });
      }

      const lowerVariant = variant.toLowerCase();

      if (variantSet.has(lowerVariant)) {
        return res.status(400).json({
          success: false,
          message: "Duplicate variant names are not allowed"
        });
      }

      variantSet.add(lowerVariant);

      if (isNaN(prices[i]) || Number(prices[i]) <= 0) {
        return res.status(400).json({
          success: false,
          message: `Invalid price for variant ${variant}`
        });
      }

      if (
        isNaN(stocks[i]) ||
        Number(stocks[i]) < 0 ||
        !Number.isInteger(Number(stocks[i]))
      ) {
        return res.status(400).json({
          success: false,
          message: `Invalid stock for variant ${variant}`
        });
      }

      variants.push({
        name: variant,
        price: Number(prices[i]),
        stock: Number(stocks[i])
      });
    }
 
    // ===== HANDLE IMAGES =====
    // multer.any() puts files in req.files; field name from front-end is "productImages"
    const imagePaths = [];
 
    if (req.files && req.files.length > 0) {
      // Filter only productImages field (safety check)
      const imageFiles = req.files.filter(f => f.fieldname === 'productImages');
 
      for (const file of imageFiles) {
        const filename = `product-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
        const outputPath = path.join("public/uploads", filename);
 
        await sharp(file.buffer || file.path)
          .resize(500, 500, { fit: "cover" })
          .jpeg({ quality: 90 })
          .toFile(outputPath);
 
        // Remove temp file if multer saved to disk (not memory storage)
        if (file.path) {
          try { fs.unlinkSync(file.path); } catch(e) {}
        }
 
        imagePaths.push(filename);
      }
    }
 
    const product = new Product({
      name,
      description,
      category,
      variants,
      images: imagePaths,
      isFeatured: isFeatured ? (isFeatured === "true" || isFeatured === true) : false
    });
 
    await product.save();
 
    res.json({ success: true });
 
  } catch (error) {
    console.error('addProduct error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};
 
export const showEditProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id).populate("category");
    const categories = await Category.find({ isDeleted: false });
 
    if (!product) return res.redirect("/admin/products");
 
    res.render("admin/edit-product", {
      product,
      categories,
      currentRoute: "/admin/products"
    });
 
  } catch (error) {
    res.status(500).send("Server Error");
  }
};
 
export const editProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
 
    const {
      name,
      description,
      category,
      variantName,
      variantPrice,
      variantStock,
      keepImages,
      isFeatured
    } = req.body;

    // ===== PRODUCT NAME VALIDATION =====
    if (!name?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Product name is required"
      });
    }

    if (name.trim().length < 3 || name.trim().length > 100) {
      return res.status(400).json({
        success: false,
        message: "Product name must be between 3 and 100 characters"
      });
    }
 
    // ===== DESCRIPTION VALIDATION =====
    if (!description?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Description is required"
      });
    }

    if (description.trim().length < 10) {
      return res.status(400).json({
        success: false,
        message: "Description must be at least 10 characters"
      });
    }

    // ===== CATEGORY VALIDATION =====
    if (!category) {
      return res.status(400).json({
        success: false,
        message: "Category is required"
      });
    }

    const categoryExists = await Category.findById(category);
    if (!categoryExists) {
      return res.status(400).json({
        success: false,
        message: "Selected category does not exist"
      });
    }

    // ===== DUPLICATE PRODUCT CHECK =====
    const existingProduct = await Product.findOne({
      _id: { $ne: product._id },
      name: { $regex: `^${name.trim()}$`, $options: "i" },
      isDeleted: false
    });

    if (existingProduct) {
      return res.status(400).json({
        success: false,
        message: "Product with this name already exists"
      });
    }

    // ===== VARIANTS - PRESERVE EXISTING IDs =====
    let variants = [];

    if (variantName && Array.isArray(variantName) && variantName.length > 0) {
      const names = Array.isArray(variantName) ? variantName : [variantName];
      const prices = Array.isArray(variantPrice) ? variantPrice : [variantPrice];
      const stocks = Array.isArray(variantStock) ? variantStock : [variantStock];
      
      const variantSet = new Set();
      
      // Create a map of existing variants by name for quick lookup
      const existingVariantsMap = new Map();
      if (product.variants && product.variants.length > 0) {
        for (const existingVariant of product.variants) {
          existingVariantsMap.set(existingVariant.name.toLowerCase(), existingVariant);
        }
      }

      for (let i = 0; i < names.length; i++) {
        const variantNameValue = names[i]?.trim();
        
        if (!variantNameValue) {
          return res.status(400).json({
            success: false,
            message: "Variant name is required"
          });
        }
        
        const lowerVariant = variantNameValue.toLowerCase();
        
        if (variantSet.has(lowerVariant)) {
          return res.status(400).json({
            success: false,
            message: "Duplicate variant names are not allowed"
          });
        }
        
        variantSet.add(lowerVariant);
        
        if (isNaN(prices[i]) || Number(prices[i]) <= 0) {
          return res.status(400).json({
            success: false,
            message: `Invalid price for variant ${variantNameValue}`
          });
        }
        
        if (isNaN(stocks[i]) || Number(stocks[i]) < 0 || !Number.isInteger(Number(stocks[i]))) {
          return res.status(400).json({
            success: false,
            message: `Invalid stock for variant ${variantNameValue}`
          });
        }
        
        // CHECK IF THIS VARIANT ALREADY EXISTS (by name)
        const existingVariant = existingVariantsMap.get(lowerVariant);
        
        if (existingVariant) {
          // PRESERVE the original _id when updating existing variant
          variants.push({
            _id: existingVariant._id,  // ← KEEP THE ORIGINAL ID!
            name: variantNameValue,
            price: Number(prices[i]),
            stock: Number(stocks[i])
          });
        } else {
          // This is a NEW variant, create without _id
          variants.push({
            name: variantNameValue,
            price: Number(prices[i]),
            stock: Number(stocks[i])
          });
        }
      }
    } else if (product.variants && product.variants.length > 0) {
      // Keep existing variants exactly as they are (with original IDs)
      variants = product.variants;
    }
 
    // ===== IMAGES =====
    let images = [];
    
    if (keepImages && keepImages !== 'undefined' && keepImages !== 'null') {
      try {
        const parsedImages = JSON.parse(keepImages);
        if (Array.isArray(parsedImages)) {
          images = parsedImages;
        } else {
          images = product.images || [];
        }
      } catch(e) {
        images = product.images || [];
      }
    } else {
      images = product.images || [];
    }
 
    if (req.files && req.files.length > 0) {
      const imageFiles = req.files.filter(f => f.fieldname === 'productImages');
 
      for (const file of imageFiles) {
        const filename = `product-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
        const outputPath = path.join("public/uploads", filename);
 
        await sharp(file.buffer || file.path)
          .resize(500, 500, { fit: "cover" })
          .jpeg({ quality: 90 })
          .toFile(outputPath);
 
        if (file.path) {
          try { fs.unlinkSync(file.path); } catch(e) {}
        }
 
        images.push(filename);
      }
    }
    
    if (images.length < 3) {
      return res.status(400).json({
        success: false,
        message: "At least 3 images are required"
      });
    }
 
    // Update product fields
    product.name = name || product.name;
    product.description = description || product.description;
    product.category = category || product.category;
    product.variants = variants.length > 0 ? variants : product.variants;
    product.images = images.length > 0 ? images : product.images;
    
    if (typeof isFeatured !== "undefined") {
      product.isFeatured = isFeatured === "true" || isFeatured === true;
    }
    
    await product.save();
    res.json({ success: true });
 
  } catch (error) {
    console.error('editProduct error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};
 
export const getProductJson = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id).populate('category');
    if (!product) return res.status(404).json({ success: false });
    res.json(product);
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false });
  }
};
 
export const toggleProductStatus = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ success: false });
    product.isBlocked = !product.isBlocked;
    await product.save();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false });
  }
};
 
export const deleteProduct = async (req, res) => {
  try {
    await Product.findByIdAndDelete(req.params.id);
    res.status(200).json({ success: true });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({ success: false });
  }
};




export const showOrders = async (req, res) => {
  try {
    const orders = await Order.find()
      .populate('user', 'name email username')  // Added 'username' to populate
      .populate('items.product', 'name price images')
      .sort({ createdAt: -1 });

    // Calculate statistics
    const stats = {
      pending: orders.filter(o => o.status === 'Pending').length,
      processing: orders.filter(o => o.status === 'Processing').length,
      shipped: orders.filter(o => o.status === 'Shipped').length,
      delivered: orders.filter(o => o.status === 'Delivered').length,
      cancelled: orders.filter(o => o.status === 'Cancelled').length,
      totalRevenue: orders.filter(o => o.status === 'Delivered').reduce((sum, o) => sum + o.totalAmount, 0)
    };

    // attach userDetails (for your EJS)
    const formattedOrders = orders.map(order => ({
      ...order.toObject(),
      userDetails: order.user
    }));

    res.render('admin/orders', {
      orders: formattedOrders,
      stats: stats,
      currentRoute: '/admin/orders'
    });

  } catch (error) {
    console.error(error);
    res.status(500).render('user/error/pageNotFound');
  }
};

export const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const order = await Order.findById(id);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    // Prevent status updates for cancelled orders
    if (order.status === 'Cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot update cancelled order' });
    }

    const oldStatus = order.status;
    order.status = status;

    if (status === 'Delivered') {
      order.deliveredAt = new Date();
    }

    // If status is changed to cancelled, cancel all items
    if (status === 'Cancelled' && oldStatus !== 'Cancelled') {
      order.items.forEach(item => {
        item.status = 'Cancelled';
      });
    }

    await order.save();

    res.json({ success: true, message: 'Order status updated successfully' });

  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const cancelOrder = async (req, res) => {
  try {
    const { id } = req.params;

    const order = await Order.findById(id);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    // Check if order can be cancelled (only Pending or Processing)
    if (!['Pending', 'Processing'].includes(order.status)) {
      return res.status(400).json({ 
        success: false, 
        message: `Cannot cancel order with status: ${order.status}. Only Pending or Processing orders can be cancelled.` 
      });
    }

    order.status = 'Cancelled';

    // cancel all items too
    order.items.forEach(item => {
      item.status = 'Cancelled';
    });

    await order.save();

    res.json({ success: true, message: 'Order cancelled successfully' });

  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const viewOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user', 'name email phone address username')  
      .populate('items.product', 'name price images description')
      .populate('address');

    if (!order) {
      return res.redirect('/admin/orders');
    }

    // Calculate order summary
    const orderSummary = {
      subtotal: order.items.reduce((sum, item) => sum + (item.price * item.quantity), 0),
      tax: order.tax || 0,
      shipping: order.shippingCost || 0,
      total: order.totalAmount,
      itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0)
    };

    res.render('admin/orderDetails', { 
      order: order.toObject(),
      orderSummary,
      currentRoute: '/admin/orders'
    });

  } catch (error) {
    console.error(error);
    res.redirect('/admin/orders');
  }
};

export const exportOrdersCSV = async (req, res) => {
  try {
    const orders = await Order.find().populate('user', 'name email username');  // Added 'username' to populate

    let csv = 'Order ID,Customer Name,Username,Email,Total Amount,Status,Order Date,Items Count\n';  // Added Username column

    orders.forEach(o => {
      const itemCount = o.items.reduce((sum, item) => sum + item.quantity, 0);
      csv += `"${o.orderId}","${o.user?.name || 'Guest'}","${o.user?.username || 'N/A'}","${o.user?.email || 'N/A'}","${o.totalAmount}","${o.status}","${new Date(o.createdAt).toLocaleDateString()}","${itemCount}"\n`;
    });

    res.header('Content-Type', 'text/csv');
    res.attachment(`orders_${new Date().toISOString().split('T')[0]}.csv`);
    return res.send(csv);

  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Error exporting orders' });
  }
};

export const printOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user', 'name email phone address username')  // Added 'username' to populate
      .populate('items.product', 'name price');

    if (!order) {
      return res.redirect('/admin/orders');
    }

    res.render('admin/printOrder', { order: order.toObject() });
  } catch (error) {
    console.error(error);
    res.redirect('/admin/orders');
  }
};

export const bulkUpdateStatus = async (req, res) => {
  try {
    const { orderIds, status } = req.body;

    if (!orderIds || !orderIds.length) {
      return res.status(400).json({ success: false, message: 'No orders selected' });
    }

    const result = await Order.updateMany(
      { _id: { $in: orderIds }, status: { $ne: 'Cancelled' } },
      { $set: { status: status, ...(status === 'Delivered' ? { deliveredAt: new Date() } : {}) } }
    );

    res.json({ 
      success: true, 
      message: `${result.modifiedCount} orders updated successfully`,
      modifiedCount: result.modifiedCount
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getRefundRequests = async (req, res) => {
  try {
    const requests = await Refund.find()
      .sort({ createdAt: -1 });

    const stats = {
      pendingRefunds: await Refund.countDocuments({ status: "Requested" }),
      approvedRefunds: await Refund.countDocuments({ status: "Approved" }),
      totalRefunded: (await Refund.find({ status: "Refunded" }))
        .reduce((sum, r) => sum + r.amount, 0)
    };

    res.render("admin/refunds", { requests, stats ,currentRoute: req.path  });

  } catch (err) {
    console.error(err);
    res.redirect("/admin");
  }
};

export const getRefundsAPI = async (req, res) => {
  try {
    const refunds = await Refund.find()
      .sort({ createdAt: -1 })
      .populate("user", "name email");

    res.json(refunds);
  } catch (error) {
    console.error("Error fetching refunds:", error);
    res.status(500).json({ message: "Server error" });
  }
};

export const updateRefundStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    const refund = await Refund.findById(id);

    if (!refund) {
      return res.json({ success: false, message: 'Refund not found' });
    }

    if (status === 'Approved' && refund.adminStatus !== 'Approved') {
      await creditWallet(
        refund.user,
        refund.amount,
        `Refund credited for order #${refund.orderId} — ${refund.productName}`,
        refund.order
      );
    }

    refund.status = status;
    refund.adminStatus = status;
    refund.adminNotes = notes;

    await refund.save();

    return res.json({ success: true, message: `Refund status updated to ${status}` });

  } catch (error) {
    console.error('updateRefundStatus error:', error);
    return res.json({ success: false, message: 'Server error' });
  }
};


export const getCouponsPage = async (req, res) => {
  try {
    const coupons = await Coupon.find().sort({ createdAt: -1 });

    // simple stats
    const totalDiscountGiven = 0; // you can calculate later if needed

    res.render('admin/coupons', {
      coupons,
      stats: { totalDiscountGiven },
      currentRoute: req.path 
    });

  } catch (error) {
    console.error(error);
    res.status(500).send('Server Error');
  }
};

export const addCoupon = async (req, res) => {
  try {
    const {
      code,
      discountType,
      discountValue,
      minPurchase,
      expiryDate
    } = req.body;

    // Validation
    if (!code || !discountType || !discountValue || !minPurchase || !expiryDate) {
      return res.json({
        success: false,
        message: 'All fields are required'
      });
    }

    if (!['percentage', 'fixed'].includes(discountType)) {
      return res.json({
        success: false,
        message: 'Invalid discount type'
      });
    }

    if (Number(discountValue) <= 0) {
      return res.json({
        success: false,
        message: 'Discount value must be greater th an 0'
      });
    }

    if (discountType === 'percentage' && Number(discountValue) > 100) {
      return res.json({
        success: false,
        message: 'Percentage discount cannot exceed 100%'
      });
    }

    if (Number(minPurchase) < 0) {
      return res.json({
        success: false,
        message: 'Minimum purchase cannot be negative'
      });
    }

    if (
      discountType === 'fixed' &&
      Number(discountValue) >= Number(minPurchase)
    ) {
      return res.json({
        success: false,
        message: 'Minimum purchase must be greater than discount amount',
      });
    }

    if (new Date(expiryDate) <= new Date()) {
      return res.json({
        success: false,
        message: 'Expiry date must be in the future'
      });
    }

    // check duplicate
    const existing = await Coupon.findOne({ code: code.toUpperCase() });
    if (existing) {
      return res.json({ success: false, message: 'Coupon already exists' });
    }
    

    const newCoupon = new Coupon({
      code,
      discountType,
      discountValue,
      minPurchase,
      expiryDate,
      description: `${discountValue}${discountType === 'percentage' ? '%' : '₹'} OFF`
    });

    await newCoupon.save();

    res.json({ success: true });

  } catch (error) {
    console.error(error);
    res.json({ success: false, message: 'Server error' });
  }
};

export const editCoupon = async (req, res) => {
  try {
    const { id } = req.params;

    const {
      code,
      discountType,
      discountValue,
      minPurchase,
      expiryDate
    } = req.body;

    console.log('Received update request:', { id, code, discountType, discountValue, minPurchase, expiryDate });

    // Validation
    if (!code || !discountType || discountValue === undefined || discountValue === null || minPurchase === undefined || minPurchase === null || !expiryDate) {
      return res.json({
        success: false,
        message: 'All fields are required'
      });
    }

    if (!['percentage', 'fixed'].includes(discountType)) {
      return res.json({
        success: false,
        message: 'Invalid discount type'
      });
    }

    if (Number(discountValue) <= 0) {
      return res.json({
        success: false,
        message: 'Discount value must be greater than 0'
      });
    }

    if (discountType === 'percentage' && Number(discountValue) > 100) {
      return res.json({
        success: false,
        message: 'Percentage discount cannot exceed 100%'
      });
    }

    if (Number(minPurchase) < 0) {
      return res.json({
        success: false,
        message: 'Minimum purchase cannot be negative'
      });
    }

    if (discountType === 'fixed' && Number(discountValue) >= Number(minPurchase)) {
      return res.json({
        success: false,
        message: 'Minimum purchase must be greater than discount amount'
      });
    }

    // Fixed date comparison - compare dates only, not times
    const selectedDate = new Date(expiryDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    if (selectedDate <= today) {
      return res.json({
        success: false,
        message: 'Expiry date must be in the future'
      });
    }

    // Update the coupon
    const updatedCoupon = await Coupon.findByIdAndUpdate(
      id, 
      {
        code: code.toUpperCase(),
        discountType,
        discountValue: Number(discountValue),
        minPurchase: Number(minPurchase),
        expiryDate: new Date(expiryDate),
        description: `${discountValue}${discountType === 'percentage' ? '%' : '₹'} OFF`,
        updatedAt: new Date()
      },
      { new: true, runValidators: true }
    );

    if (!updatedCoupon) {
      return res.json({
        success: false,
        message: 'Coupon not found'
      });
    }

    console.log('Coupon updated successfully:', updatedCoupon);
    res.json({ success: true, coupon: updatedCoupon });

  } catch (error) {
    console.error('Edit coupon error:', error);
    res.json({ 
      success: false, 
      message: error.message || 'Failed to update coupon'
    });
  }
};


export const deleteCoupon = async (req, res) => {
  try {
    const { id } = req.params;

    await Coupon.findByIdAndDelete(id);

    res.json({ success: true });

  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false });
  }
};



export const getSalesReport = async (req, res) => {
  try {
    const { range, startDate, endDate } = req.query;

    let filter = { status: { $nin: ['cancelled', 'returned'] } }; // ✅ exclude cancelled/returned

    const now = new Date();
    let start, end;

    if (range === 'daily') {
      start = new Date(now);
      start.setHours(0, 0, 0, 0);
      end = new Date(now);
      end.setHours(23, 59, 59, 999);
    }

    if (range === 'weekly') {
      const day = now.getDay();
      start = new Date(now);
      start.setDate(now.getDate() - day);
      start.setHours(0, 0, 0, 0);
      end = new Date(now);
      end.setHours(23, 59, 59, 999);
    }

    if (range === 'yearly') {
      start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
    }

    // ✅ Custom date overrides range
    if (startDate && endDate) {
      const s = new Date(startDate);
      const e = new Date(endDate);

      // ✅ Validation
      if (isNaN(s) || isNaN(e)) {
        return res.render('admin/salesReport', {
          orders: [], stats: { totalOrders: 0, totalAmount: 0, totalDiscount: 0 },
          range: '', startDate, endDate,
          error: 'Invalid date format',
          currentRoute: req.path
        });
      }

      if (s > e) {
        return res.render('admin/salesReport', {
          orders: [], stats: { totalOrders: 0, totalAmount: 0, totalDiscount: 0 },
          range: '', startDate, endDate,
          error: 'Start date cannot be after end date',
          currentRoute: req.path
        });
      }

      if (e > now) {
        return res.render('admin/salesReport', {
          orders: [], stats: { totalOrders: 0, totalAmount: 0, totalDiscount: 0 },
          range: '', startDate, endDate,
          error: 'End date cannot be in the future',
          currentRoute: req.path
        });
      }

      start = s;
      end = new Date(endDate);
      end.setHours(23, 59, 59, 999); // ✅ include full end day
    }

    if (start && end) {
      filter.createdAt = { $gte: start, $lte: end };
    }

    const orders = await Order.find(filter)
      .populate('user', 'name email username')
      .sort({ createdAt: -1 });

    let totalOrders = orders.length;
    let totalAmount = 0;
    let totalDiscount = 0;

    orders.forEach((order) => {
      totalAmount += order.totalAmount || 0;
      totalDiscount += order.couponDiscount || 0;
    });

    return res.render('admin/salesReport', {
      orders,
      stats: { totalOrders, totalAmount, totalDiscount },
      range: range || '',
      startDate: startDate || '',
      endDate: endDate || '',
      error: null,
      currentRoute: req.path
    });

  } catch (err) {
    console.error('Sales Report Error:', err);
    return res.status(500).send('Internal Server Error');
  }
};

export const downloadSalesExcel = async (req, res) => {
  try {
    const { range, startDate, endDate } = req.query;

    let filter = { status: { $nin: ['cancelled', 'returned'] } };
    const now = new Date();
    let start, end;

    if (range === 'daily') {
      start = new Date(now); start.setHours(0,0,0,0);
      end = new Date(now); end.setHours(23,59,59,999);
    }
    if (range === 'weekly') {
      start = new Date(now); start.setDate(now.getDate() - now.getDay()); start.setHours(0,0,0,0);
      end = new Date(now); end.setHours(23,59,59,999);
    }
    if (range === 'yearly') {
      start = new Date(now.getFullYear(), 0, 1);
      end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
    }
    if (startDate && endDate) {
      start = new Date(startDate);
      end = new Date(endDate); end.setHours(23,59,59,999);
    }
    if (start && end) filter.createdAt = { $gte: start, $lte: end };

    const orders = await Order.find(filter)
      .populate('user', 'name email username')
      .sort({ createdAt: -1 });

    // ✅ Build CSV manually — no extra library needed
    const rows = [
      ['Date', 'Order ID', 'Customer', 'Email', 'Amount', 'Coupon Discount', 'Final Price']
    ];

    orders.forEach(order => {
      const name = order.user?.name || order.user?.username || 'N/A';
      const email = order.user?.email || 'N/A';
      const amount = (order.totalAmount || 0).toFixed(2);
      const discount = (order.couponDiscount || 0).toFixed(2);
      const final = ((order.totalAmount || 0) - (order.couponDiscount || 0)).toFixed(2);
      rows.push([
        new Date(order.createdAt).toLocaleDateString(),
        order.orderId,
        name,
        email,
        amount,
        discount,
        final
      ]);
    });

    const csv = rows.map(r => r.join(',')).join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="sales-report.csv"');
    return res.send(csv);

  } catch (err) {
    console.error('Excel download error:', err);
    res.status(500).send('Failed to download');
  }
};

export const downloadSalesPDF = async (req, res) => {
  try {
    const { range, startDate, endDate } = req.query;
 
    let filter = { status: { $nin: ['cancelled', 'returned'] } };
    const now = new Date();
    let start, end;
 
    if (range === 'daily') {
      start = new Date(now); start.setHours(0,0,0,0);
      end = new Date(now); end.setHours(23,59,59,999);
    }
    if (range === 'weekly') {
      start = new Date(now); start.setDate(now.getDate() - now.getDay()); start.setHours(0,0,0,0);
      end = new Date(now); end.setHours(23,59,59,999);
    }
    if (range === 'yearly') {
      start = new Date(now.getFullYear(), 0, 1);
      end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
    }
    if (startDate && endDate) {
      start = new Date(startDate);
      end = new Date(endDate); end.setHours(23,59,59,999);
    }
    if (start && end) filter.createdAt = { $gte: start, $lte: end };
 
    const orders = await Order.find(filter)
      .populate('user', 'name email username')
      .sort({ createdAt: -1 });
 
    let totalAmount = 0;
    let totalDiscount = 0;
    orders.forEach(o => {
      totalAmount += o.totalAmount || 0;
      totalDiscount += o.couponDiscount || 0;
    });
 
    const PDFDocument = (await import('pdfkit')).default;
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
 
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="ZFocus-SalesReport.pdf"');
    doc.pipe(res);
 
    // ===== HEADER =====
    doc.rect(0, 0, 595, 90).fill('#0a0a0a');
 
    doc.fillColor('#D4AF37')
      .fontSize(22)
      .font('Helvetica-Bold')
      .text('Z-FOCUS', 50, 30);
 
    doc.fillColor('#ffffff')
      .fontSize(10)
      .font('Helvetica')
      .text('Sales Report', 50, 55);
 
    // ===== REPORT META =====
    doc.fillColor('#000')
      .fontSize(16)
      .font('Helvetica-Bold')
      .text('SALES REPORT', 50, 110);
 
    const dateLabel = startDate && endDate
      ? `${new Date(startDate).toLocaleDateString('en-IN')} – ${new Date(endDate).toLocaleDateString('en-IN')}`
      : range
        ? range.charAt(0).toUpperCase() + range.slice(1)
        : 'All Time';
 
    doc.fontSize(10)
      .font('Helvetica')
      .fillColor('#444')
      .text(`Period   : ${dateLabel}`, 50, 138)
      .text(`Generated: ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`, 50, 153)
      .text(`Total Orders: ${orders.length}`, 50, 168);
 
    // ===== STATS BOX =====
    doc.rect(300, 115, 245, 80).stroke('#D4AF37');
 
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#b8960c')
      .text('SUMMARY', 315, 122);
 
    doc.fontSize(10).font('Helvetica').fillColor('#333')
      .text(`Gross Amount     : Rs.${totalAmount.toLocaleString('en-IN')}`, 315, 138)
      .text(`Coupon Deductions: Rs.${totalDiscount.toLocaleString('en-IN')}`, 315, 153)
      .text(`Net Revenue      : Rs.${(totalAmount - totalDiscount).toLocaleString('en-IN')}`, 315, 168);
 
    // ===== TABLE HEADER HELPER =====
    const drawTableHeader = (yPos) => {
      doc.moveTo(50, yPos - 5).lineTo(545, yPos - 5).stroke('#aaa');
 
      doc.fontSize(10)
        .font('Helvetica-Bold')
        .fillColor('#b8960c')
        .text('Date',     50,  yPos)
        .text('Order ID', 130, yPos)
        .text('Customer', 230, yPos)
        .text('Amount',   340, yPos, { width: 80, align: 'right' })
        .text('Discount', 420, yPos, { width: 65, align: 'right' })
        .text('Final',    485, yPos, { width: 60, align: 'right' });
 
      doc.moveTo(50, yPos + 18).lineTo(545, yPos + 18).stroke('#aaa');
    };
 
    const tableTop = 220;
    drawTableHeader(tableTop);
 
    // ===== TABLE ROWS =====
    let y = tableTop + 28;
    const pageHeight = 750;
 
    for (const order of orders) {
 
      const name     = order.user?.name || order.user?.username || 'N/A';
      const amount   = order.totalAmount || 0;
      const discount = order.couponDiscount || 0;
      const final    = amount - discount;
      const date     = new Date(order.createdAt).toLocaleDateString('en-IN');
 
      if (y > pageHeight) {
        doc.addPage();
        y = 50;
        drawTableHeader(y);
        y += 28;
      }
 
      doc.fontSize(9)
        .font('Helvetica')
        .fillColor('#222')
        .text(date,                50,  y)
        .text(`#${order.orderId}`, 130, y, { width: 95 })
        .text(name,                230, y, { width: 105 })
        .text(`Rs.${amount.toLocaleString('en-IN')}`,   340, y, { width: 80, align: 'right' })
        .text(`Rs.${discount.toLocaleString('en-IN')}`, 420, y, { width: 65, align: 'right' })
        .text(`Rs.${final.toLocaleString('en-IN')}`,    485, y, { width: 60, align: 'right' });
 
      y += 22;
    }
 
    doc.moveTo(50, y + 5).lineTo(545, y + 5).stroke('#aaa');
 
    // ===== TOTALS ROW =====
    y += 18;
    doc.fontSize(10)
      .font('Helvetica-Bold')
      .fillColor('#000')
      .text('TOTAL',                                                        50,  y)
      .text(`Rs.${totalAmount.toLocaleString('en-IN')}`,                   340, y, { width: 80, align: 'right' })
      .text(`Rs.${totalDiscount.toLocaleString('en-IN')}`,                 420, y, { width: 65, align: 'right' })
      .text(`Rs.${(totalAmount - totalDiscount).toLocaleString('en-IN')}`, 485, y, { width: 60, align: 'right' });
 
    // ===== FOOTER =====
    doc.fontSize(9)
      .font('Helvetica')
      .fillColor('#888')
      .text('Z-FOCUS — Premium Camera Equipment', 50, 780, { align: 'center' })
      .text('support@zfocus.com  |  www.zfocus.com', 50, 793, { align: 'center' });
 
    doc.end();
 
  } catch (err) {
    console.error('Sales PDF error:', err);
    res.status(500).send('Failed to generate PDF');
  }
};

export const getAdminDashboard = async (req, res) => {
  try {
    const filter = req.query.filter || 'monthly';
    let chartLabels = [];
    let chartData = [];
    
    // Get current date
    const now = new Date();
    const currentYear = now.getFullYear();
    
    // =========================
    // REVENUE DATA WITH PROPER DATE RANGES
    // =========================
    if (filter === 'yearly') {
      // Show last 5 years
      const years = [];
      for (let i = 4; i >= 0; i--) {
        years.push(currentYear - i);
      }
      
      const sales = await Order.aggregate([
        {
          $match: {
            createdAt: {
              $gte: new Date(currentYear - 4, 0, 1),
              $lte: new Date(currentYear, 11, 31)
            }
          }
        },
        {
          $group: {
            _id: { year: { $year: "$createdAt" } },
            revenue: { $sum: "$totalAmount" }
          }
        }
      ]);
      
      // Create a map of year -> revenue
      const revenueMap = {};
      sales.forEach(s => {
        revenueMap[s._id.year] = s.revenue;
      });
      
      // Fill data for all years
      chartLabels = years;
      chartData = years.map(year => revenueMap[year] || 0);
      
    } else if (filter === 'daily') {
      // Show last 30 days
      const days = [];
      for (let i = 29; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        days.push(date);
      }
      
      const sales = await Order.aggregate([
        {
          $match: {
            createdAt: {
              $gte: new Date(now.setDate(now.getDate() - 30)),
              $lte: new Date()
            }
          }
        },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
              day: { $dayOfMonth: "$createdAt" }
            },
            revenue: { $sum: "$totalAmount" }
          }
        }
      ]);
      
      // Create a map of date string -> revenue
      const revenueMap = {};
      sales.forEach(s => {
        const dateKey = `${s._id.year}-${s._id.month}-${s._id.day}`;
        revenueMap[dateKey] = s.revenue;
      });
      
      // Fill data for all days
      chartLabels = days.map(d => `${d.getDate()}/${d.getMonth() + 1}`);
      chartData = days.map(d => {
        const dateKey = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
        return revenueMap[dateKey] || 0;
      });
      
    } else {
      // DEFAULT: Monthly - Show all months of current year
      const months = [
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
      ];
      
      const sales = await Order.aggregate([
        {
          $match: {
            createdAt: {
              $gte: new Date(currentYear, 0, 1),
              $lte: new Date(currentYear, 11, 31)
            }
          }
        },
        {
          $group: {
            _id: { month: { $month: "$createdAt" } },
            revenue: { $sum: "$totalAmount" }
          }
        }
      ]);
      
      // Create a map of month -> revenue
      const revenueMap = {};
      sales.forEach(s => {
        revenueMap[s._id.month] = s.revenue;
      });
      
      // Fill data for all 12 months
      chartLabels = months;
      chartData = months.map((_, index) => revenueMap[index + 1] || 0);
    }
    
    // =========================
    // TOP PRODUCTS (Fixed with proper population)
    // =========================
    const topProducts = await Order.aggregate([
      { $unwind: "$items" },
      { 
        $group: { 
          _id: "$items.product", 
          totalSold: { $sum: "$items.quantity" } 
        } 
      },
      { $sort: { totalSold: -1 } },
      { $limit: 10 },
      { 
        $lookup: { 
          from: "products", 
          localField: "_id", 
          foreignField: "_id", 
          as: "product" 
        } 
      },
      { $unwind: { path: "$product", preserveNullAndEmptyArrays: true } },
      { 
        $project: { 
          name: { $ifNull: ["$product.name", "Deleted Product"] }, 
          totalSold: 1 
        } 
      }
    ]);

    // =========================
    // TOP CATEGORIES (Fixed aggregation)
    // =========================
    const topCategories = await Order.aggregate([
      { $unwind: "$items" },
      { 
        $lookup: { 
          from: "products", 
          localField: "items.product", 
          foreignField: "_id", 
          as: "product" 
        } 
      },
      { $unwind: { path: "$product", preserveNullAndEmptyArrays: true } },
      { 
        $lookup: { 
          from: "categories", 
          localField: "product.category", 
          foreignField: "_id", 
          as: "category" 
        } 
      },
      { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
      { 
        $group: { 
          _id: { $ifNull: ["$category._id", null] }, 
          name: { $first: { $ifNull: ["$category.name", "Uncategorized"] } }, 
          count: { $sum: 1 } 
        } 
      },
      { $match: { _id: { $ne: null } } },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]);

    // =========================
    // TOP BRANDS (Fixed aggregation)
    // =========================
    const topBrands = await Order.aggregate([
      { $unwind: "$items" },
      { 
        $lookup: { 
          from: "products", 
          localField: "items.product", 
          foreignField: "_id", 
          as: "product" 
        } 
      },
      { $unwind: { path: "$product", preserveNullAndEmptyArrays: true } },
      { 
        $group: { 
          _id: { $ifNull: ["$product.brand", "Unknown"] }, 
          revenue: { $sum: { $multiply: ["$items.quantity", "$items.price"] } } 
        } 
      },
      { $sort: { revenue: -1 } },
      { $limit: 10 },
      { 
        $project: { 
          name: "$_id", 
          revenue: 1, 
          _id: 0 
        } 
      }
    ]);

    const cleanedBrands = topBrands.map(b => ({
      name: b.name || "Unknown",
      revenue: b.revenue || 0
    }));

    return res.render("admin/dashboard", {
      chartLabels,
      chartData,
      topProducts,
      topCategories,
      topBrands: cleanedBrands,
      currentFilter: filter,
      currentRoute: req.path
    });

  } catch (err) {
    console.error("Dashboard Error:", err);
    return res.status(500).send("Server Error");
  }
};


export const logout = (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Logout error:', err);
      return res.redirect('/admin/dashboard');
    }
    
    res.clearCookie('admin.sid');
    return res.redirect('/admin');
  });
};
