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

export const showLoginPage = (req,res) => {
  try{
    console.log('welcome admin')
    res.render('admin/login',{
      message: null
    });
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

    const user = await User.findOne({ email });

    if (!user) {
      return res.render('admin/login', {
        message: 'Invalid email or password'
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      req.session.user = null;
      req.session.isUser = false;

      return res.render('admin/login', {
        message: 'Invalid email or password'
      });
    }

    // Success login
    req.session.user = user._id;
    req.session.isUser = true;

    return res.redirect('/');
  } catch (error) {
    console.error(error);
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
      //isBlocked: user.isBlocked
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

export const showEditCustomer = async (req,res) => {
  try{
    const {id} = req.params;

    const customer  = await User.findById(id).lean();

    if(!customer){
      return res.redirect('/admin/customers');
    }

    res.render('admin/edit-customers',{
      customer
    });
  }catch(error){
    console.error('Edit customer page error: ',error);
    res.redirect('/admin/customers');
  }
};

export const updateCustomer = async (req,res) => {
  try{
    const {id} = req.params;
    const {fullname , email} = req.body;

    await User.findByIdAndUpdate(id,{
      fullname,
      email
    });

    res.redirect('/admin/customers');
  }catch(error){
    console.error(error);
    res.redirect('/admin/customers');
  }
}


export const loadCategory = async (req, res) => {
  try {
    const categories = await Category.find({ isDeleted: false }).lean();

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
    const { name, description, shippingCharge } = req.body; // FIXED: Added shippingCharge to destructuring

    const existing = await Category.findOne({ name });
    if (existing) {
      return res.json({ success: false, message: "Category already exists" });
    }

    const newCategory = new Category({
      name,
      description,
      shippingCharge: shippingCharge || 0, // FIXED: Now using the destructured variable
      image: req.file ? req.file.filename : null
    });

    await newCategory.save();

    res.json({ success: true });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: "Error creating category" });
  }
};

export const updateCategory = async (req, res) => {
  try {
    const { name, description, shippingCharge } = req.body; // FIXED: Added shippingCharge to destructuring

    const updateData = {
      name,
      description,
      shippingCharge: shippingCharge || 0 // FIXED: Now using the destructured variable
    };

    if (req.file) {
      updateData.image = req.file.filename;
    }

    await Category.findByIdAndUpdate(req.params.id, updateData);

    res.json({ success: true });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: "Error updating category" });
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

    const filter = {
      isDeleted: false,
      
    };

    const totalProducts = await Product.countDocuments(filter);

    const products = await Product.find(filter)
      .populate("category")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const categories = await Category.find({ isDeleted: false  }).lean();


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

    if (!name || !description || !category) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }

    // ===== HANDLE VARIANTS =====
    const variants = [];
    if (variantName && variantPrice && variantStock) {
      const names  = Array.isArray(variantName)  ? variantName  : [variantName];
      const prices = Array.isArray(variantPrice) ? variantPrice : [variantPrice];
      const stocks = Array.isArray(variantStock) ? variantStock : [variantStock];
      for (let i = 0; i < names.length; i++) {
        variants.push({
          name:  names[i],
          price: Number(prices[i]),
          stock: Number(stocks[i])
        });
      }
    }

    // ===== HANDLE IMAGES WITH VALIDATION =====
    const imagePaths = [];
    const allowedImageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml'];
    const maxImageSize = 2 * 1024 * 1024; // 2MB

    if (req.files && req.files.length > 0) {
      const imageFiles = req.files.filter(f => f.fieldname === 'productImages');

      // Validate each file
      for (const file of imageFiles) {
        // Check file type
        if (!allowedImageTypes.includes(file.mimetype)) {
          return res.status(400).json({ 
            success: false, 
            message: `Invalid file type: ${file.originalname}. Only images (JPG, PNG, GIF, WEBP) are allowed.` 
          });
        }

        // Check file size
        if (file.size > maxImageSize) {
          return res.status(400).json({ 
            success: false, 
            message: `File too large: ${file.originalname}. Maximum size is 2MB.` 
          });
        }
      }

      // Process valid files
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

        imagePaths.push(filename);
      }
    }

    // Check if at least 3 images are uploaded
    if (imagePaths.length < 3) {
      return res.status(400).json({ 
        success: false, 
        message: "Please upload at least 3 product images." 
      });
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
 
    // ===== VARIANTS =====
    const variants = [];
    if (variantName && Array.isArray(variantName) && variantName.length > 0) {
      const names = Array.isArray(variantName) ? variantName : [variantName];
      const prices = Array.isArray(variantPrice) ? variantPrice : [variantPrice];
      const stocks = Array.isArray(variantStock) ? variantStock : [variantStock];

      for (let i = 0; i < names.length; i++) {
        const existingVariant = product.variants?.[i]; // same index = same variant being edited

        variants.push({
          _id: existingVariant ? existingVariant._id : new mongoose.Types.ObjectId(),
          name: names[i],
          price: Number(prices[i]),
          stock: Number(stocks[i])
        });
      }
    } else if (product.variants && product.variants.length > 0) {
      for (let i = 0; i < product.variants.length; i++) {
        variants.push(product.variants[i]);
      }
    }
    // ===== IMAGES =====
    let images = [];
    
    // Parse keepImages if provided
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
 
    // Append any newly uploaded images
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
 
    // Update product fields - PRESERVE isBlocked and isActive
    product.name = name || product.name;
    product.description = description || product.description;
    product.category = category || product.category;
    product.variants = variants.length > 0 ? variants : product.variants;
    product.images = images.length > 0 ? images : product.images;
    
    // IMPORTANT: Preserve existing status fields
    // DO NOT change isBlocked or isActive unless explicitly provided
    if (typeof isFeatured !== "undefined") {
      product.isFeatured = isFeatured === "true" || isFeatured === true;
    }
    
    // Ensure status fields remain unchanged
    // Keep existing isBlocked and isActive values
    product.isBlocked = product.isBlocked; // Preserve original
    product.isActive = product.isActive; // Preserve original
 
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

export const updateItemStatus = async (req, res) => {
    try {
        const { orderId, itemId } = req.params;
        const { status } = req.body;
        
        // Validate status
        const validStatuses = ['Active', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Return Requested', 'Returned'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: 'Invalid status' });
        }
        
        // Find the order
        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }
        
        // Find the specific item in the order
        const itemIndex = order.items.findIndex(item => item._id.toString() === itemId);
        if (itemIndex === -1) {
            return res.status(404).json({ success: false, message: 'Item not found in order' });
        }
        
        const item = order.items[itemIndex];
        const oldStatus = item.status;
        
        // Update item status
        item.status = status;
        
        // If status is 'Delivered', update stock levels if needed
        if (status === 'Delivered' && oldStatus !== 'Delivered') {
            await Product.updateOne(
              {
                  _id: item.product,
                  "variants._id": item.variant
              },
              {
                  $inc: {
                    "variants.$.stock": item.quantity
                  }
              }
            );
        }
        
        // If status is 'Cancelled', restore stock
        if (status === 'Cancelled' && oldStatus !== 'Cancelled') {
            await Product.updateOne(
              {
                  _id: item.product,
                  "variants._id": item.variant
              },
              {
                  $inc: {
                    "variants.$.stock": item.quantity
                  }
              }
            );
        }
        
        // Check if all items have the same status to update order status
        const allItemsStatus = order.items.map(item => item.status);
        const allSameStatus = allItemsStatus.every(s => s === status);
        const allDelivered = allItemsStatus.every(s => s === 'Delivered');
        const allCancelled = allItemsStatus.every(s => s === 'Cancelled');
        
        // Update order status based on item statuses
        if (allDelivered) {
            order.status = 'Delivered';
            order.deliveredAt = new Date();
        } else if (allCancelled) {
            order.status = 'Cancelled';
        } else if (allSameStatus && status !== 'Active') {
            order.status = status;
        } else if (allItemsStatus.some(s => s === 'Cancelled') && allItemsStatus.some(s => s !== 'Cancelled')) {
            order.status = 'Partially Cancelled';
        }
        
        await order.save();
        
        // Populate product details before sending response
        const populatedOrder = await Order.findById(orderId)
            .populate('user', 'username email phone')
            .populate('address');
        
        // Send success response with updated order data
        res.status(200).json({
            success: true,
            message: `Item status updated to ${status}`,
            order: populatedOrder
        });
        
    } catch (error) {
        console.error('Error updating item status:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Failed to update item status',
            error: error.message 
        });
    }
};

// Cancel individual item
export const cancelItem = async (req, res) => {
    try {
        const { orderId, itemId } = req.params;
        const { reason } = req.body;
        
        // Find the order
        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }
        
        // Find the specific item in the order
        const itemIndex = order.items.findIndex(item => item._id.toString() === itemId);
        if (itemIndex === -1) {
            return res.status(404).json({ success: false, message: 'Item not found in order' });
        }
        
        const item = order.items[itemIndex];
        
        // Check if item is already cancelled or delivered
        if (item.status === 'Cancelled') {
            return res.status(400).json({ success: false, message: 'Item is already cancelled' });
        }
        
        if (item.status === 'Delivered') {
            return res.status(400).json({ success: false, message: 'Cannot cancel delivered item' });
        }
        
        // Update item status to cancelled
        item.status = 'Cancelled';
        item.cancellationReason = reason || 'Cancelled by admin';
        
        // Restore product stock for this item
        // await restoreProductStock(item.product, item.variantId, item.quantity);
        
        // Check if all items are cancelled or partially cancelled
        const allItemsCancelled = order.items.every(item => item.status === 'Cancelled');
        const someItemsCancelled = order.items.some(item => item.status === 'Cancelled');
        
        if (allItemsCancelled) {
            order.status = 'Cancelled';
            order.cancellationReason = 'All items cancelled';
        } else if (someItemsCancelled) {
            order.status = 'Partially Cancelled';
        }
        
        // Update order total if needed (for refund calculations)
        // You might want to calculate refund amount here
        
        await order.save();
        
        // Populate product details before sending response
        const populatedOrder = await Order.findById(orderId)
            .populate('user', 'username email phone')
            .populate('address');
        
        res.status(200).json({
            success: true,
            message: 'Item cancelled successfully',
            order: populatedOrder
        });
        
    } catch (error) {
        console.error('Error cancelling item:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Failed to cancel item',
            error: error.message 
        });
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
      return res.json({ success: false, message: "Refund not found" });
    }

    refund.adminStatus = status;
    refund.adminNotes = notes;

    await refund.save();

    return res.json({ success: true });

  } catch (error) {
    console.error(error);
    res.json({ success: false, message: "Server error" });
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

    await Coupon.findByIdAndUpdate(id, {
      code,
      discountType,
      discountValue,
      minPurchase,
      expiryDate,
      description: `${discountValue}${discountType === 'percentage' ? '%' : '₹'} OFF`
    });

    res.json({ success: true });

  } catch (error) {
    console.error(error);
    res.json({ success: false });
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

   const page = parseInt(req.query.page)||1;
   const limit = 7;
   const skip = (page -1) * limit;

    let filter = {};

    const now = new Date();
    let start, end;

    // ---------------------------
    // RANGE FILTER
    // ---------------------------
    if (range === "daily") {
      start = new Date(now.setHours(0, 0, 0, 0));
      end = new Date();
    }

    if (range === "weekly") {
      const day = now.getDay();
      start = new Date(now);
      start.setDate(now.getDate() - day);
      start.setHours(0, 0, 0, 0);
      end = new Date();
    }

    if (range === "yearly") {
      start = new Date(now.getFullYear(), 0, 1);
      end = new Date();
    }

    // ---------------------------
    // CUSTOM DATE FILTER
    // ---------------------------
    if (startDate && endDate) {
      start = new Date(startDate);
      end = new Date(endDate);
    }

    if (start && end) {
      filter.createdAt = { $gte: start, $lte: end };
    }

    // ---------------------------
    // FETCH ORDERS
    // ---------------------------
    const orders = await Order.find(filter)
      .populate("user", "username email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    // ---------------------------
    // CALCULATE STATS
    // ---------------------------
    let totalOrders = await Order.countDocuments(filter);
    let totalAmount = 0;
    let totalDiscount = 0;

    orders.forEach((order) => {
      totalAmount += order.totalAmount || 0;
      totalDiscount += order.couponDiscount || 0;
    });

    const stats = {
      totalOrders,
      totalAmount,
      totalDiscount,
    };

    // ---------------------------
    // RENDER EJS PAGE
    // ---------------------------

    const totalPages = Math.ceil(totalOrders / limit);

    return res.render("admin/salesReport", {
      orders,
      stats,
      range: range || "",
      startDate: startDate || "",
      endDate: endDate || "",
      totalPages,
      currentPage: page,
      currentRoute: req.path 
    });
  } catch (err) {
    console.error("Sales Report Error:", err);
    return res.status(500).send("Internal Server Error");
  }
};

export const getAdminDashboard = async (req, res) => {
  try {
    const filter = req.query.filter || 'monthly';
    let grouping = {};
    let sortOrder = {};

    // Dynamic grouping based on filter
    if (filter === 'yearly') {
      grouping = { year: { $year: "$createdAt" } };
      sortOrder = { "_id.year": 1 };
    } else if (filter === 'daily') {
      grouping = { 
        year: { $year: "$createdAt" }, 
        month: { $month: "$createdAt" }, 
        day: { $dayOfMonth: "$createdAt" } 
      };
      sortOrder = { "_id.year": 1, "_id.month": 1, "_id.day": 1 };
    } else {
      // Default: Monthly
      grouping = { 
        year: { $year: "$createdAt" }, 
        month: { $month: "$createdAt" } 
      };
      sortOrder = { "_id.year": 1, "_id.month": 1 };
    }

    const sales = await Order.aggregate([
      { $group: { _id: grouping, revenue: { $sum: "$totalAmount" } } },
      { $sort: sortOrder }
    ]);

    // Format labels for the graph
    const chartLabels = sales.map(s => {
      if (filter === 'yearly') return `${s._id.year}`;
      if (filter === 'daily') return `${s._id.day}/${s._id.month}/${s._id.year}`;
      return `${s._id.month}/${s._id.year}`;
    });
    
    const chartData = sales.map(s => s.revenue);

    // --- Keep your existing Top Products, Categories, and Brands logic here ---
    // =========================
    // TOP PRODUCTS
    // =========================
    const topProducts = await Order.aggregate([
      { $unwind: "$items" },
      { $group: { _id: "$items.product", totalSold: { $sum: "$items.quantity" } } },
      { $sort: { totalSold: -1 } },
      { $limit: 10 },
      { $lookup: { from: "products", localField: "_id", foreignField: "_id", as: "product" } },
      { $unwind: "$product" },
      { $project: { name: "$product.name", totalSold: 1 } }
    ]);

    // =========================
    // TOP CATEGORIES
    // =========================
    const topCategories = await Order.aggregate([
      { $unwind: "$items" },
      { $lookup: { from: "products", localField: "items.product", foreignField: "_id", as: "product" } },
      { $unwind: "$product" },
      { $lookup: { from: "categories", localField: "product.category", foreignField: "_id", as: "category" } },
      { $unwind: "$category" },
      { $group: { _id: "$category._id", name: { $first: "$category.name" }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]);

    // =========================
    // TOP BRANDS
    // =========================
    const topBrands = await Order.aggregate([
      { $unwind: "$items" },
      { $lookup: { from: "products", localField: "items.product", foreignField: "_id", as: "product" } },
      { $unwind: "$product" },
      { $group: { _id: "$product.brand", revenue: { $sum: { $multiply: ["$items.quantity", "$items.price"] } } } },
      { $sort: { revenue: -1 } },
      { $limit: 10 },
      { $project: { name: "$_id", revenue: 1, _id: 0 } }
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
      currentFilter: filter, // Added to keep track of active UI button
      currentRoute: req.path
    });

  } catch (err) {
    console.error("Dashboard Error:", err);
    return res.status(500).send("Server Error");
  }
};


export const logout = (req, res) => {
  req.session.isAdmin = null;

  req.session.destroy((err) => {
    if (err) {
      console.log(err);
      return res.redirect('/admin/customers');
    }

    res.clearCookie('admin.sid');
    return res.redirect('/admin');
  });
};