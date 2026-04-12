import User from '../../models/userschema.js';
import Product from '../../models/products.js';
import Category from '../../models/category.js';
import bcrypt from 'bcrypt';
import path from 'path';
import fs from 'fs';
import sharp from 'sharp';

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

    if (!email || !password) {
      return res.render('user/Auth/login', {
        message: 'Email and password are required'
      });
    }

    
    if (
      email === process.env.ADMIN_EMAIL &&
      password === process.env.ADMIN_PASSWORD
    ) {
      req.session.isAdmin = true;
      req.session.isUser = false;

      return res.redirect('/admin/customers');
    }

    
    const user = await User.findOne({ email });

    if (!user) {
      return res.render('user/Auth/login', {
        message: 'Invalid credentials'
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.render('user/Auth/login', {
        message: 'Invalid credentials'
      });
    }

    req.session.user = user._id;
    req.session.isUser = true;
    req.session.isAdmin = false;

    return res.redirect('/');

  } catch (error) {
    console.error(error);
    res.status(500).render('user/error/pageNotFound');
  }
};


export const showCustomers = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 5; // customers per page
    const skip = (page - 1) * limit;

    const totalCustomers = await User.countDocuments({ role: 'user' });

    const customers = await User.find({ role: 'user' })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const formattedCustomers = customers.map(user => ({
      _id: user._id,
      name: user.fullname || user.username,
      email: user.email,
      isBlocked: user.isBlocked,
      orderCount: 0,
      totalSpent: 0,
      createdAt: user.createdAt
    }));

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
    const { name, description } = req.body;

    const existing = await Category.findOne({ name });
    if (existing) {
      return res.json({ success: false, message: "Category already exists" });
    }

    const newCategory = new Category({
      name,
      description,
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
    const { name, description } = req.body;

    const updateData = {
      name,
      description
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
 
    // ===== VARIANTS =====
    const variants = [];
    if (variantName && Array.isArray(variantName) && variantName.length > 0) {
      const names = Array.isArray(variantName) ? variantName : [variantName];
      const prices = Array.isArray(variantPrice) ? variantPrice : [variantPrice];
      const stocks = Array.isArray(variantStock) ? variantStock : [variantStock];
      
      for (let i = 0; i < names.length; i++) {
        variants.push({
          name: names[i],
          price: Number(prices[i]),
          stock: Number(stocks[i])
        });
      }
    } else if (product.variants && product.variants.length > 0) {
      // Keep existing variants if none provided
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

export const logout = (req, res) => {
  req.session.destroy(() => {
    res.redirect('/admin/login');
  });
};
