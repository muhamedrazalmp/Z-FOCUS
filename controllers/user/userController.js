import User from '../../models/userschema.js';
import generateOtp from '../../utils/generateOtp.js';
import addressModel from '../../models/Address.js';
import fetch from 'node-fetch';
import bcrypt from 'bcrypt';
import checkPincode from '../../utils/checkPincode.js';
import Address from '../../models/Address.js';
import Product from '../../models/products.js';
import Category from '../../models/category.js';
import mongoose from 'mongoose';
import Cart from '../../models/cart.js';
import Wishlist from '../../models/wishlist.js';
import Order from '../../models/Order.js';
import * as service from '../../service/user/auth.service.js';
import UserOtp from '../../models/UserOtp.js';
import Refund from '../../models/refundModel.js';
import Coupon from '../../models/coupon.js';
import Wallet from '../../models/walletModel.js';
import razorpay from '../../config/razorpay.js';
import crypto from 'crypto';
import { generateRefCode } from '../../utils/referralCode.js';
import Review from '../../models/reviewModel.js';
import Contact from '../../models/Contact.js';
// import items from 'razorpay/dist/types/items.js'


const getHomePage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    
    if (!userId) {
      return res.redirect('/login');
    }

    const user = await User.findById(userId);
    
    if (!user || user.isBlocked) {
      delete req.session.user;      
      res.clearCookie('zfocus.sid');
      return res.redirect('/login');
    }

    res.render('user/home/land', {
      user: user,
      username: user.username || user.fullname,
      email: user.email,
      isLoggedIn: true
    });
  } catch (error) {
    console.error('Home page error:', error);
    res.render('user/error/pageNotfound');
  }
};

const getProfilePage = async (req, res, next) => {
  try {
    const userId = req.session.user?.id;

    if (!userId) {
      return res.redirect('/login');
    }

    const user = await User.findById(userId).select('username email phone bio referralCode referralBalance referredCount hasAppliedReferral isBlocked');

    if (!user || user.isBlocked) {
      delete req.session.user;
      res.clearCookie('connect.sid');
      return res.redirect('/login');
    }

    if (!user.referralCode) {
      user.referralCode = await generateRefCode(user.username);
      await user.save();
    }

    const wallet = await Wallet.findOne({ user: userId });

    res.render('user/home/profile', {
      user: {
        ...user.toObject(),
        referralCode: user.referralCode || 'GENERATING...',
        referralBalance: user.referralBalance || 0,
        referredCount: user.referredCount || 0
      },
      wallet: wallet || { balance: 0 },
      username: user.username || user.fullname,
      email: user.email
    });
  } catch (error) {
    console.error('Profile page error:', error);
    res.render('user/error/pageNotfound');
  }
};


const getEditProfile = async (req, res) => {
    try {
        const userId = req.session.user?.id || req.user?._id;
        
        if (!userId) {
            return res.redirect('/login');
        }
        
        const user = await User.findById(userId);

        res.render('user/home/edit', {
          user
        })
    } catch (error) {
        console.error('Edit profile page error:', error);
        res.render('user/error/pageNotfound');
    }
}

const editProfile = async (req, res) => {
  try {   

    let userId = req.session.user.id || (req.user && req.user.id);

    if (!userId) {
      return res.redirect('/login');
    }
    
    const { fullname, email, phone, bio } = req.body;

    const user = await User.findById(userId);
    if (!user) return res.redirect('/profile');

    let avatar = user.avatar;
    if (req.file) avatar = req.file.filename;
    
    const newEmail = email;
    const emailChanged = user.email !== newEmail;

    if(emailChanged && user.googleId){
      req.flash('error','Google users change their email address');
      return res.redirect('/edit');
    }

    if (emailChanged) {

      const existingUser = await User.findOne({ email: newEmail });

      if (existingUser && existingUser._id.toString() !== userId) {
        req.flash('error', 'Email already in use');
        return res.redirect('/edit');
      }

      await User.findByIdAndUpdate(userId, { 
        pendingEmail: newEmail,
        username: fullname,  
        phone,
        bio,
        avatar
      });

      console.log("Sending OTP to new email:", email);

      req.session.userId = user._id;
      await service.createOtp(user._id,newEmail);

      req.flash('success', `OTP sent to ${email}. Please verify to update your profile.`);
      return res.redirect('/verify-profile-otp')
    }

    if(fullname=="test"){
      req.flash('error',`You can't use 'test' as your name`);
        return res.redirect('/edit')
    }


    if (phone) {
    const phoneRegex = /^(?:\+91|0)?[6-9]\d{9}$/;

      if (!phoneRegex.test(phone)) {
        req.flash('error', 'Please enter a valid phone number');
        return res.redirect('/edit');
      }
    }

    // update directly
    user.username = fullname;
    user.email = email;
    user.phone = phone;
    user.bio = bio;
    user.avatar = avatar;

    await user.save();

    req.flash('success', 'Profile updated successfully');
    res.redirect('/profile');
  } catch (error) {
    console.error('Edit profile error:', error);
    req.flash('error', 'Failed to update profile');
    res.redirect('/edit');
  }
};

const loadVerify = async (req, res) => {
  try {
    const userId = req.session.userId;
    const user = userId ? await User.findById(userId) : null;

    res.render('user/home/email-verify', {
      pendingEmail: user?.pendingEmail || null
    });
  } catch (error) {
    res.render('user/error/pageNotfound');
  }
};

const verifyProfileOtp = async (req, res) => {
  try {
    const { otp } = req.body;
    console.log("users",req.session.user);

    const verified = await service.verifyOtp(req.session.user.id, otp);
    if (!verified) {
      req.flash('error', 'Invalid or expired OTP');
      return res.redirect('/email-verify');
    }
    delete req.session.user;
    req.flash('success', 'Email verified successfully! Please login.');
    res.redirect('/login');
  } catch (error) {
    res.render('user/error/pageNotfound');
  }
};

const verifyProfileEmail = async (req,res) => {
  try{
    
    const{ otp } = req.body;
    const userId = req.session.userId;
  
    const result = await service.verifyEmailChanged(userId,otp);
  
    if(!result.success){
      req.flash('error',result.message);
      return res.redirect('/verify-profile-otp');
    }

     await User.findByIdAndUpdate(userId, {
      email: result.email,
      pendingEmail: null
    });

    await UserOtp.deleteMany({ user: userId });

    req.flash('success', 'Email changed successfully! Please login with your new email.');
    req.session.destroy(() => {
      res.redirect('/login');
    });
  }catch(error){
    console.error('Email change verification error:', error);
    req.flash('error', 'Failed to verify OTP');
    res.redirect('/verify-profile-otp');
  }
}

const resentOtp = async (req, res) => {
  try {
    const userId = req.session.userId;

    if (!userId) {
      req.flash('error', 'Session expired. Please login again.');
      return res.redirect('/profile');
    }

    const user = await User.findById(userId);

    if (!user || !user.pendingEmail) {
      req.flash('error', 'No pending email change request found.');
      return res.redirect('/edit');
    }

    // ✅ Use the correct function
    const result = await service.resendPendingEmailOtp(userId);

    if (!result) {
      req.flash('error', 'Failed to resend OTP. Please try again.');
      return res.redirect('/verify-profile-otp');
    }

    req.flash('success', 'OTP resent successfully');
    res.redirect('/verify-profile-otp');
  } catch (error) {
    console.error('Resend profile OTP error:', error);
    req.flash('error', 'Something went wrong.');
    res.redirect('/verify-profile-otp');
  }
};

const loadchangePassword = async (req,res) => {
    try{
        res.render('user/home/reset');
    }catch(error){
        res.render('user/error/pageNotfound');
    }
}

const loadChangeVerify = async (req, res) => {
  try {
    if (!req.session.pendingPassword) {
      return res.redirect('/change');
    }
    res.render('user/home/forgot-verify');
  } catch (error) {
    res.render('user/error/pageNotfound');
  }
};

const verifyChangePassword = async (req, res) => {
  try {
    const { otp } = req.body;
    const userId = req.session.passwordUserId;
    const pendingPassword = req.session.pendingPassword;

    if (!userId || !pendingPassword) {
      req.flash('error', 'Session expired. Please try again.');
      return res.redirect('/change');
    }

    const verified = await service.verifyOtp(userId, otp);

    if (!verified) {
      req.flash('error', 'Invalid or expired OTP');
      return res.redirect('/change-verify');
    }

    // ✅ OTP valid — now actually update the password
    await User.findByIdAndUpdate(userId, {
      password: pendingPassword
    });

    // Clean up session
    delete req.session.pendingPassword;
    delete req.session.passwordUserId;

    req.flash('success', 'Password changed successfully!');
    res.redirect('/profile');

  } catch (error) {
    console.error('Verify change password error:', error);
    req.flash('error', 'Failed to verify OTP');
    res.redirect('/change-verify');
  }
};

const resendChangeOtp = async (req, res) => {
  try {
    const userId = req.session.passwordUserId;
    if (!userId) {
      req.flash('error', 'Session expired. Please try again.');
      return res.redirect('/change');
    }

    const user = await User.findById(userId);
    await service.createOtp(userId, user.email);

    req.flash('success', 'OTP resent successfully');
    res.redirect('/change-verify');
  } catch (error) {
    console.error('Resend change OTP error:', error);
    req.flash('error', 'Failed to resend OTP');
    res.redirect('/change-verify');
  }
};

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
      req.flash('error', 'Please login first');
      return res.redirect('/login');
    }

    if (!currentPassword || !newPassword || !confirmPassword) {
      req.flash('error', 'All fields are required');
      return res.redirect('/change');
    }
    if (newPassword.length < 8) {
      req.flash('error', 'Password must be at least 8 characters long');
      return res.redirect('/change');
    }
    if (newPassword !== confirmPassword) {
      req.flash('error', 'Passwords do not match');
      return res.redirect('/change');
    }

    const user = await User.findById(userId);

    if (!user.password) {
      req.flash('error', 'Cannot change password for Google login accounts');
      return res.redirect('/change');
    }

    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
    if (!isCurrentPasswordValid) {
      req.flash('error', 'Current password is incorrect');
      return res.redirect('/change');
    }

    const isSamePassword = await bcrypt.compare(newPassword, user.password);
    if (isSamePassword) {
      req.flash('error', 'New password must be different from current password');
      return res.redirect('/change');
    }

    // ✅ Don't change password yet — send OTP first
    // Store hashed new password in session temporarily
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    req.session.pendingPassword = hashedPassword;
    req.session.passwordUserId = userId;

    await service.createOtp(userId, user.email);

    req.flash('success', `OTP sent to ${user.email}. Please verify to confirm password change.`);
    return res.redirect('/change-verify');

  } catch (error) {
    console.error('Change password error:', error);
    req.flash('error', 'An error occurred. Please try again.');
    res.redirect('/change');
  }
};

const loadAddress = async (req,res) => {
    try{

      const userId = req.session.user?.id || req.user?._id;

      if(!userId){
        res.redirect('/login');
      }

      const {from } = req.query;

      const address =  await addressModel.find({user:userId})
      
       const addresses = await addressModel
      .find({ user: userId })
      .sort({ isDefault: -1, createdAt: -1 });

      res.render('user/home/address', {
        addresses,
        from: from || ''
      });

    }catch(error){
      console.log(error);
        res.render('user/error/pageNotfound');
    }
}

const loadAddaddress = async (req, res) => {
  try {
    const { from } = req.query;  
    res.render('user/home/add-address', { from: from || '' ,  messages: req.flash() });  
  } catch (error) {
    console.log(error);
    res.render('user/error/pageNotfound');
  }
};

const validatePincode = async (req, res) => {
  try {
    const { pincode } = req.params;

    if (!/^\d{6}$/.test(pincode)) {
      return res.json({ success: false, message: "Invalid pincode format" });
    }

    const response = await fetch(
      `https://api.postalpincode.in/pincode/${pincode}`
    );
    const data = await response.json();

    if (
      !data ||
      data[0].Status !== "Success" ||
      !data[0].PostOffice?.length
    ) {
      return res.json({ success: false, message: "Pincode not found" });
    }

    const postOffice = data[0].PostOffice[0];

    res.json({
      success: true,
      city: postOffice.Block || postOffice.Name,
      state: postOffice.State,
    });
  } catch (error) {
    res.json({ success: false, message: "Server error" });
  }
};

const addAddress = async (req, res) => {
  try {
    const {label, fullName, phone, street, city, state, pincode, country, isDefault , from} = req.body;

    if (!fullName || !phone || !street || !city || !state || !pincode || !country || !label) {
      req.flash('error', 'All fields are required');
      return res.redirect('/add-address');
    }
    
    if (!/^\d{6}$/.test(pincode)) {
      req.flash('error', 'Invalid pincode format');
      return res.redirect('/add-address');
    }
    const pincodeData = await checkPincode(pincode);  
     
    if (!pincodeData) {
      req.flash("error", "Invalid or non-existent pincode");
      return res.redirect("/add-address");
    }


    const correctedCity = pincodeData.city;
    const correctedState = pincodeData.state;

    const userId = req.session.user?.id || req.user?._id;
    
    if (!userId) {
      return res.redirect('/login');
    }


    if (phone) {
    const phoneRegex = /^(?:\+91|0)?[6-9]\d{9}$/;

      if (!phoneRegex.test(phone)) {
        req.flash('error', 'Please enter a valid phone number');
        return res.redirect('/add-address');
      }
    }

    const existAddress = await addressModel.findOne({
      user: userId,
      fullName: fullName,
      phone: phone,
      street: street,
      city: correctedCity,
      state: correctedState,
      pincode: pincode,
      country: country
    })

    if(existAddress){
      req.flash('error',`This address already exists in your address book`);
      return res.redirect('/add-address');
    }

    if (isDefault) {
      await addressModel.updateMany(
        {user: userId},
        {$set: {isDefault: false}}
      );
    }

    await addressModel.create({
      user: userId,
      label,
      fullName,
      phone,
      street,
      city: correctedCity,
      state: correctedState,
      pincode,
      country,
      isDefault: !!isDefault,
    });

    req.flash('success', 'Address added successfully');
    if (from === "checkout") {
      return res.redirect("/checkout");
    }

    res.redirect("/address");

  } catch (error) {
    console.error('Add address error:', error);
    req.flash('error', 'Failed to add address');
    res.redirect("/add-address");
  }
};

const checkDuplicateAddress = async (req, res) => {
  try {
    const { fullName, phone, street, city, state, pincode, country } = req.body;
    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
      return res.json({ exists: false });
    }

    const existAddress = await addressModel.findOne({
      user: userId,
      fullName: fullName,
      phone: phone,
      street: street,
      city: city,
      state: state,
      pincode: pincode,
      country: country
    });

    if (existAddress) {
      return res.json({ 
        exists: true, 
        message: 'This address already exists in your address book.' 
      });
    }

    res.json({ exists: false });
  } catch (error) {
    console.error('Check duplicate address error:', error);
    res.json({ exists: false });
  }
};

const loadEditAddress = async (req,res) => {
   try{
    const userId = req.session.user?.id || req.user?._id;

    if(!userId){
      return res.redirect('/login');
    }

    const { from } = req.query; 
    const { id } = req.params;

    const address = await Address.findOne({ _id: id, user: userId });

    if (!address) {
      return res.redirect('/address');
    }

    res.render('user/home/edit-address', {
      address,
      from: from || ''
    });

  }catch(error){
    console.log(error);
    res.render('user/error/pageNotfound');
  }
}

const editAddress = async (req, res) => {
  try {
    const { id } = req.params;
    const { from } = req.body; 
    const { label, fullName, phone, street, pincode, isDefault } = req.body;

    const userId = req.session.user?.id || req.user?._id;
    if (!userId) return res.redirect("/login");

    const address = await Address.findOne({ _id: id, user: userId });
    if (!address) return res.redirect("/address");

    if (!label || !fullName || !phone || !street || !pincode) {
      return res.redirect(`/edit-address/${id}`);
    }

    if (!/^\d{6}$/.test(pincode)) {
      return res.redirect(`/edit-address/${id}`);
    }

    const pincodeData = await checkPincode(pincode);
    if (!pincodeData) {
      req.flash("error", "Invalid or non-existent pincode");
      return res.redirect(`/edit-address/${id}`);
    }

    if (isDefault) {
      await Address.updateMany(
        { user: userId },
        { $set: { isDefault: false } }
      );
    }

    address.label = label;
    address.fullName = fullName;
    address.phone = phone;
    address.street = street;
    address.pincode = pincode;
    address.city = pincodeData.city;
    address.state = pincodeData.state;
    address.country = "India";
    address.isDefault = !!isDefault;

    await address.save();
    
    if (from === "checkout") {
      return res.redirect("/checkout");
    }

    res.redirect("/address");
    
  } catch (error) {
    console.error("Edit address error:", error);
    res.redirect("/address");
  }
};

const deleteAddress = async (req, res) => {
  try {
    const { id } = req.params;
    const { from } = req.query;        
 
    const userId = req.session.user?.id || req.user?._id;
    if (!userId) return res.redirect('/login');
 
    const address = await Address.findOne({ _id: id, user: userId });
 
    if (!address) {
      req.flash('error', 'Address not found');
      return res.redirect(from === 'checkout' ? '/checkout' : '/address');
    }

    if(address.isDefault){
      req.flash('error',`You can't delete your default address`)
      return res.redirect(from === 'checkout' ? '/checkout' : '/address');
    }

    const wasDefault = address.isDefault;
     
    if (wasDefault) {
      const another = await Address.findOne({ user: userId });
      if (another) {
        another.isDefault = true;
        await another.save();
      }
    }

    await Address.deleteOne({ _id: id });
 
    req.flash('success', 'Address deleted');
    return res.redirect(from === 'checkout' ? '/checkout' : '/address');
 
  } catch (error) {
    console.error('Delete address error:', error);
    res.redirect('/address');
  }
};

const loadShopPage = async (req, res) => {

  const page = parseInt(req.query.page) || 1;
  const limit = 4;
  const skip = (page - 1) * limit;

  const categories = await Category.find({ isDeleted: false });

  const totalProducts = await Product.countDocuments({
    isDeleted: false,
    isActive: true,
  });

  const products = await Product.find({
    isDeleted: false,
    isActive: true,
  })
  .populate("category")
  .sort({ createdAt: -1 })
  .skip(skip)
  .limit(limit);

  // Transform products to match template expectations
  const transformedProducts = products.map(product => {
    const firstVariant = product.variants && product.variants.length > 0 ? product.variants[0] : null;

    const productPrice = firstVariant ? firstVariant.price : 0;

    let productOffer = 0;
    if (product.offer?.isActive) {
      const now = new Date();
      const offerValid = 
        product.offer.startDate <= now && 
        product.offer.endDate >= now &&
        product.offer.discountValue > 0;
        
      if (offerValid && product.offer.discountType === 'percentage') {
        productOffer = product.offer.discountValue;
      }
    } else {
      productOffer = product.discount || 0;
    }
    const categoryOffer = product.category?.categoryOffer || 0;

    // Take the highest offer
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

  res.render("user/home/shop", {
    products: transformedProducts,
    categories,
    selectedCategories: [],
    selectedPrices: [],
    selectedSort: null,
    searchQuery: "",
    currentPage: page,
    totalPages,
    totalProducts
  });
};

const filterShopProducts = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 4; 

    const { sort, category, price, search } = req.query;

    const categories = await Category.find({ isDeleted: false });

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

    
    let products = await Product.find(query).populate("category");

    
    if (category) {
      const catArray = Array.isArray(category) ? category : [category];

      products = products.filter(p =>
        catArray.includes(p.category?._id.toString())
      );
    }

    
    if (price) {
      const priceArray = Array.isArray(price) ? price : [price];

      products = products.filter(p => {
        const productPrice = p.variants?.[0]?.price || 0;

        return priceArray.some(range => {
          if (range === "0-10,000") return productPrice <= 10000;
          if (range === "10,001-50,000") return productPrice > 10001 && productPrice <= 50000;
          if (range === "50,001-2,00,000") return productPrice > 50001 && productPrice <= 200000;
          if (range === "2,00,001-above") return productPrice > 200001;
          return false;
        });
      });
    }

  
    const getPrice = (p) => p.variants?.[0]?.price || 0;

    if (sort === "priceLowHigh")
      products.sort((a, b) => getPrice(a) - getPrice(b));

    if (sort === "priceHighLow")
      products.sort((a, b) => getPrice(b) - getPrice(a));

    if (sort === "aToZ")
      products.sort((a, b) => a.name.localeCompare(b.name));

    if (sort === "zToA")
      products.sort((a, b) => b.name.localeCompare(a.name));

    if (sort === "newest")
      products.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const selectedCategories =
      category ? (Array.isArray(category) ? category : [category]) : [];

    const selectedPrices =
      price ? (Array.isArray(price) ? price : [price]) : [];

    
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

    res.render("user/home/shop", {
      products: transformedProducts,
      categories,
      selectedCategories,
      selectedPrices,
      selectedSort: sort || null,
      searchQuery: search || "",
      currentPage: page,
      totalPages,
      totalProducts
    });

  } catch (error) {
    console.log("Filter Shop Error:", error);
    res.render("user/error/pageNotfound");
  }
};

const loadProductDetails = async (req, res) => {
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

    const productOffer = product.discount || 0;
    const categoryOffer = product.category?.categoryOffer || 0;
    const bestOffer = Math.max(productOffer, categoryOffer);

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
      isWishlisted = wishlist?.products?.includes(productId) || false;
    }

    const relatedProducts = await Product.find({
      category: product.category._id,
      _id: { $ne: product._id },
      isDeleted: false,
      isActive: true
    }).limit(4).lean();

    res.render("user/home/product-details", {
      product,
      relatedProducts,
      isWishlisted,
      user: req.session.user || null
    });

  } catch (error) {
    console.log("Error in loadProductDetails:", error);
    res.status(500).render("user/error/pageNotfound");
  }
};

const addToCart = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const productId = req.params.productId;
    const quantity = parseInt(req.body?.quantity) || 1;
    let variantId = req.body?.variantId;

  
    const MAX_LIMIT = 2;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please login to add items to cart",
        redirect: "/login"
      });
    }

    const product = await Product.findById(productId);

    if (!product) {
      return res.json({ success: false, message: "Product not found" });
    }

    if (product.isBlocked || !product.isActive) {
      return res.json({
        success: false,
        message: "Product is currently unavailable"
      });
    }

    let selectedVariant;

    if (variantId) {
      selectedVariant = product.variants.find(
        v => v._id.toString() === variantId
      );
    } else {
      selectedVariant = product.variants.find(v => v.stock > 0);

      if (selectedVariant) {
        variantId = selectedVariant._id.toString();
      }
    }

    if (!selectedVariant) {
      return res.json({
        success: false,
        message: "Variant not found or out of stock"
      });
    }

    const stock = selectedVariant.stock;

    if (stock <= 0) {
      return res.json({
        success: false,
        message: "This variant is out of stock"
      });
    }

    if (quantity > stock) {
      return res.json({
        success: false,
        message: `Only ${stock} items available in stock`
      });
    }

    if (quantity > MAX_LIMIT) {
      return res.json({
        success: false,
        message: `Maximum ${MAX_LIMIT} units allowed per product`
      });
    }

    let userCart = await Cart.findOne({ user: userId });

    if (!userCart) {
      userCart = new Cart({
        user: userId,
        items: [{
          product: productId,
          variant: variantId,
          quantity: quantity
        }]
      });
    } else {
      const existingItemIndex = userCart.items.findIndex(
        item =>
          item.product &&
          item.product.toString() === productId &&
          item.variant &&
          item.variant.toString() === variantId
      );

      if (existingItemIndex !== -1) {
        const currentQty = userCart.items[existingItemIndex].quantity;
        const newQty = currentQty + quantity;

        if (newQty > MAX_LIMIT) {
          return res.json({
            success: false,
            message: `You can only buy ${MAX_LIMIT} units of this product`
          });
        }

        if (newQty > stock) {
          return res.json({
            success: false,
            message: `Only ${stock} items available in stock`
          });
        }

        userCart.items[existingItemIndex].quantity = newQty;
      } else {
        userCart.items.push({
          product: productId,
          variant: variantId,
          quantity: quantity
        });
      }
    }

    await userCart.save();

    await Wishlist.findOneAndUpdate(
      { user: userId },
      {
        $pull: {
          products: new mongoose.Types.ObjectId(productId)
        }
      }
    );

    res.json({
      success: true,
      message: "Product added to cart successfully",
      cartCount: userCart.items.length
    });

  } catch (error) {
    console.log("Error in addToCart:", error);
    res.status(500).json({
      success: false,
      message: "Failed to add product to cart. Please try again."
    });
  }
};

const getCartPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    let userCart = await Cart.findOne({ user: userId })
      .populate({
        path: "items.product",
        populate: { path: "category" }
      })
      .populate("coupon");

    // =========================
    // FETCH AVAILABLE COUPONS
    // =========================
    const coupons = await Coupon.find({
      isActive: true,
      expiryDate: { $gt: new Date() }
    }).sort({ createdAt: -1 });

   if (!userCart) {
      return res.render("user/home/cart", {
        cart: {
          items: [],
          subtotal: 0,
          totalMrp: 0,
          couponDiscount: 0,
          couponCode: null,
          shipping: 0,
          gst: 0,
          grandTotal: 0
        },
        coupons,
        inactiveMessages: []
      });
    }

      // =========================
      // INACTIVE PRODUCT MESSAGES + AUTO-CLAMP QUANTITY
      // =========================
      const inactiveMessages = [];
      let stockUpdated = false;
      let cartModified = false;

      for (const item of userCart.items) {
        const product = item.product;

        if (!product) {
          inactiveMessages.push("A product was removed from your cart.");
          continue;
        }

        if (product.isBlocked) {
          inactiveMessages.push(`${product.name} was removed because it was blocked by admin.`);
          continue;
        }

        if (product.isDeleted) {
          inactiveMessages.push(`${product.name} is no longer available.`);
          continue;
        }

        if (!product.isActive) {
          inactiveMessages.push(`${product.name} is currently unavailable.`);
          continue;
        }

        const variant = product.variants?.find(
          v => v._id.toString() === item.variant.toString()
        );

        if (!variant) {
          inactiveMessages.push(`"${product.name}" was removed from your cart because its variant is no longer available.`);
          continue;
        }

        // Auto update quantity to available stock
       if (item.quantity > variant.stock) {
        if (variant.stock > 0) {
          inactiveMessages.push(
            `"${product.name}" quantity was reduced from ${item.quantity} to ${variant.stock} due to limited stock.`
          );
          item.quantity = variant.stock;
          cartModified = true;
        } else {
          inactiveMessages.push(
            `"${product.name}" was removed from your cart as it is now out of stock.`
          );
        }
      }
      }

      if (cartModified) {
        userCart.markModified("items");
        await userCart.save();
      }

      let subtotal = 0;
      let totalMrp = 0;
      let shipping = 0;

      // =========================
      // FILTER INVALID ITEMS (MODIFIED)
      // =========================
      userCart.items = userCart.items.filter(item => {
        const product = item.product;

        if (!product || product.isDeleted || product.isBlocked || !product.isActive) {
          return false;
        }

        const variant = product.variants?.find(
          v => v._id.toString() === item.variant.toString()
        );

        // ✅ Keep item if variant exists and stock > 0 OR quantity was already clamped to stock
        if (!variant) return false;

        return variant.stock > 0;
      });
      
    // =========================
    // SHIPPING CALCULATION
    // =========================
    userCart.items.forEach(item => {
      const category = item.product?.category;

      if (category?.shippingCharge) {
        shipping += category.shippingCharge * item.quantity;
      }
    });

    // =========================
    // ITEMS MAPPING
    // =========================
    let productDiscountTotal = 0;
    const items = userCart.items.map(item => {
      const product = item.product;

      const variant = product.variants.find(
        v => v._id.toString() === item.variant.toString()
      );

      if (!variant) return null;

     const originalPrice = variant.price || 0;
      const mrp = variant.mrp || originalPrice;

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

    const price =
        bestOffer > 0
          ? Math.round(originalPrice - (originalPrice * bestOffer / 100))
          : originalPrice;

      const savedAmount = originalPrice - price;
      productDiscountTotal += savedAmount * item.quantity;

      const image = product.images?.length
        ? product.images[0]
        : "no-image.png";

      subtotal += price * item.quantity;
      totalMrp += mrp * item.quantity;

    return {
      id: product._id,
      variantId: variant._id,
      name: product.name,
      price,
      mrp,
      originalPrice,
      image,
      quantity: item.quantity,
      variant: variant.name,
      stock: variant.stock,
      offer: bestOffer
    };
    }).filter(Boolean);

    // =========================
    // RECALCULATE COUPON
    // =========================
    let couponDiscount = 0;
    let couponCode = null;

    if (
      userCart.coupon &&
      userCart.coupon.isActive &&
      new Date(userCart.coupon.expiryDate) > new Date()
    ) {
      const coupon = userCart.coupon;

      // CHECK MIN PURCHASE
      if (subtotal >= coupon.minPurchase) {

        if (coupon.discountType === "percentage") {
          couponDiscount =
            (subtotal * coupon.discountValue) / 100;

          if (coupon.maxDiscount) {
            couponDiscount = Math.min(
              couponDiscount,
              coupon.maxDiscount
            );
          }

        } else {
          couponDiscount = coupon.discountValue;
        }

        // PREVENT NEGATIVE TOTAL
        couponDiscount = Math.min(couponDiscount, subtotal);

        couponCode = coupon.code;

      } else {

        // REMOVE INVALID COUPON
        userCart.coupon = null;
        userCart.couponCode = null;
        userCart.couponDiscount = 0;

        await userCart.save();
      }
    }

    // =========================
    // SAVE UPDATED DISCOUNT
    // =========================
    userCart.couponDiscount = couponDiscount;
    await userCart.save();

    // =========================
    // FINAL TOTALS
    // =========================
    const taxableAmount = subtotal - couponDiscount;
    const gst = taxableAmount * 0.18;
    const grandTotal = taxableAmount + gst + shipping;

    res.render("user/home/cart", {
      cart: {
        items,
        subtotal,
        totalMrp,
        couponDiscount,
        couponCode,
        shipping,
        gst,
        grandTotal,
        productDiscountTotal
      },
      coupons,
      inactiveMessages
    });

  } catch (error) {
    console.log(error);
    res.render("user/error/pageNotfound");
  }
};


const updateCartQuantity = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const { productId, variantId, change } = req.body;

    const cart = await Cart.findOne({ user: userId });

    if (!cart) {
      return res.json({ success: false });
    }

    const item = cart.items.find(
      i =>
        i.product.toString() === productId &&
        i.variant.toString() === variantId
    );

    if (!item) {
      return res.json({ success: false });
    }

    const product = await Product.findById(productId);

    const variant = product.variants.find(
      v => v._id.toString() === item.variant.toString()
    );

    if (!variant) {
      return res.json({
        success: false,
        message: "Variant not found"
      });
    }

    const stock = variant.stock;

    const MAX_LIMIT = 2;

    // FIXED: apply change
    const newQty = item.quantity + Number(change);

    // minimum 1
    if (newQty < 1) {
      item.quantity = 1;
    }

    // max limit 2
    else if (newQty > MAX_LIMIT) {
      return res.json({
        success: false,
        message: `You can only purchase ${MAX_LIMIT} units of this product`
      });
    }

    // stock check
    else if (newQty > stock) {
      return res.json({
        success: false,
        message: `Only ${stock} items available`
      });
    }

    else {
      item.quantity = newQty;
    }

    await cart.save();

    res.json({
      success: true,
      quantity: item.quantity
    });

  } catch (error) {
    console.log(error);
    res.json({ success: false });
  }
};

const removeCart = async (req, res) => {
    try {
        
        const { productId } = req.params;
        const { variantId } = req.query;
      
        const userId = req.session.user?.id || req.user?._id;
      
        await Cart.findOneAndUpdate(
            { user: userId },
            {
                $pull: {
                    items: {
                        product: new mongoose.Types.ObjectId(productId),
                        variant: new mongoose.Types.ObjectId(variantId)
                    }
                }
            }
        );

        return res.json({ success: true });

    } catch (error) {
        console.error("removeCart error:", error);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const getWishlistPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const wishlist = await Wishlist.findOne({ user: userId })
      .populate({
        path: "products",
        populate: { path: "category" }
      });

    if (!wishlist || wishlist.products.length === 0) {
      return res.render("user/home/wishlist", {
        products: [],
        inactiveMessages: []
      });
    }

    let inactiveMessages = [];

    const validProducts = wishlist.products
      .filter(product => {
        if (!product) return false;

        if (!product.isActive) {
          inactiveMessages.push(`${product.name} is currently inactive`);
          return false;
        }

        if (product.isDeleted) {
          inactiveMessages.push(`${product.name} has been removed`);
          return false;
        }

        if (product.isBlocked) {
          inactiveMessages.push(`${product.name} is blocked by admin`);
          return false;
        }

        return true;
      })
      .map(product => {
        const productObj = product.toObject();

        const productOffer = productObj.discount || 0;
        const categoryOffer = productObj.category?.categoryOffer || 0;

        const bestOffer = Math.max(productOffer, categoryOffer);

        productObj.effectiveDiscount = bestOffer;

        if (productObj.variants?.length > 0) {
          const basePrice = productObj.variants[0].price;

          productObj.originalPrice = basePrice;
          productObj.displayPrice =
            basePrice - (basePrice * bestOffer / 100);

          productObj.hasOffer = bestOffer > 0;
          productObj.offerPercentage = bestOffer;
        } else {
          productObj.originalPrice = 0;
          productObj.displayPrice = 0;
          productObj.hasOffer = false;
          productObj.offerPercentage = 0;
        }

        return productObj;
      });

    res.render("user/home/wishlist", {
      products: validProducts,
      inactiveMessages
    });

  } catch (error) {
    console.log(error);
    res.render("user/error/pageNotfound");
  }
};

const toggleWishlist = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const productId = req.params.productId;

    let wishlist = await Wishlist.findOne({ user: userId });

    if (!wishlist) {
      wishlist = new Wishlist({
        user: userId,
        products: [productId]
      });
      await wishlist.save();
      return res.json({ success: true, added: true });
    }

    const index = wishlist.products.indexOf(productId);

    if (index > -1) {
      wishlist.products.splice(index, 1);
      await wishlist.save();
      return res.json({ success: true, removed: true });
    } else {
      wishlist.products.push(productId);
      await wishlist.save();
      return res.json({ success: true, added: true });
    }

  } catch (error) {
    console.log(error);
    res.json({ success: false, message: "Error updating wishlist" });
  }
};

const clearWishlist = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    await Wishlist.findOneAndUpdate(
      { user: userId },
      { $set: { products: [] } }
    );

    res.json({ success: true });

  } catch (error) {
    console.log(error);
    res.json({ success: false });
  }
};

const addAllToCart = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const wishlist = await Wishlist.findOne({ user: userId })
      .populate("products");

    if (!wishlist || wishlist.products.length === 0) {
      return res.json({ success: false, message: "Wishlist is empty" });
    }

    let cart = await Cart.findOne({ user: userId });

    if (!cart) {
      cart = new Cart({ user: userId, items: [] });
    }

    let count = 0;

    let inactiveMessages = [];

for (const product of wishlist.products) {

  // PRODUCT BLOCKED / INACTIVE
  if (
    !product ||
    !product.isActive ||
    product.isDeleted ||
    product.isBlocked
  ) {

    inactiveMessages.push(
      `${product?.name || "Product"} is currently unavailable`
    );

    continue;
  }

  // NO VARIANTS
  if (!product.variants || product.variants.length === 0) {

      inactiveMessages.push(
        `${product.name} has no available variants`
      );

      continue;
    }

    const variant = product.variants[0];

    // OUT OF STOCK
    if (variant.stock <= 0) {

      inactiveMessages.push(
        `${product.name} is out of stock`
      );

      continue;
    }

    cart.items.push({
      product: product._id,
      variant: variant._id,
      quantity: 1
    });

    count++;
  }

    await cart.save();

    wishlist.products = [];
    await wishlist.save();

    res.json({
    success: true,
    count,
    inactiveMessages
  });


  } catch (error) {
    console.log(error);
    res.json({ success: false });
  }
};


const applyCoupon = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { couponCode } = req.body;

    if (!couponCode) {
      return res.json({ success: false, message: "Enter coupon code" });
    }

    const cart = await Cart.findOne({ user: userId }).populate({
      path: "items.product",
      populate: { path: "category" }
    });

    if (!cart || cart.items.length === 0) {
      return res.json({ success: false, message: "Cart is empty" });
    }

    let subtotal = 0;
    let shippingCost = 0;

    for (const item of cart.items) {
      const product = item.product;
      const variant = product.variants.find(
        v => v._id.toString() === item.variant.toString()
      );
      if (!variant) continue;

      
      const originalPrice = variant.price || 0;
      const productOffer = product.discount || 0;
      const categoryOffer = product.category?.categoryOffer || 0;
      const bestOffer = Math.max(productOffer, categoryOffer);
      const price = Math.round(originalPrice - (originalPrice * bestOffer / 100));

      subtotal += price * item.quantity;

      if (product.category?.shippingCharge) {
        shippingCost += product.category.shippingCharge;
      }
    }

    const coupon = await Coupon.findOne({
      code: couponCode.toUpperCase(),
      isActive: true
    });

    if (!coupon) {
      return res.json({ success: false, message: "Invalid coupon" });
    }

    if (coupon.expiryDate < new Date()) {
      return res.json({ success: false, message: "Coupon expired" });
    }

    if (subtotal < coupon.minPurchase) {
      return res.json({
        success: false,
        message: `Minimum ₹${coupon.minPurchase} required`
      });
    }

   
    if (coupon.maxUsage > 0 && coupon.usedCount >= coupon.maxUsage) {
      return res.json({ success: false, message: "Coupon usage limit reached" });
    }


    const userUsage = coupon.usedBy.find(
      u => u.user.toString() === userId.toString()
    );
    if (userUsage && userUsage.count >= coupon.usagePerUser) {
      return res.json({ success: false, message: "You have already used this coupon" });
    }
    let discount = 0;

    if (coupon.discountType === "percentage") {
      discount = (subtotal * coupon.discountValue) / 100;

      if (coupon.maxDiscount) {
        discount = Math.min(discount, coupon.maxDiscount);
      }
    } else {
      discount = coupon.discountValue;
    }

    // Prevent discount exceeding subtotal
    discount = Math.min(discount, subtotal);

    const subtotalAfterDiscount = subtotal - discount;

  
    cart.coupon = coupon._id;
    cart.couponCode = coupon.code;
    cart.couponDiscount = discount;

    await cart.save();

   
    req.session.appliedCoupon = {
      code: coupon.code,
      discount
    };

    return res.json({
      success: true,
      couponDiscount: discount,
      subtotalAfterDiscount,
      shippingCost
    });

  } catch (err) {
    console.error(err);
    res.json({ success: false, message: "Something went wrong" });
  }
};


const createRazorpayOrder = async (req, res) => {
  try {

    let { amount } = req.body;

    amount = Number(amount);

    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid amount"
      });
    }
    req.session.lastRazorpayAmount = amount;


    if (process.env.NODE_ENV !== "production" && amount > 35000) {

      console.log("Large amount detected in test mode");

      amount = 500;
    }

    const options = {
      amount: Math.round(amount * 100),
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
      payment_capture: 1
    };

    if (req.body.selectedAddress) {
       req.session.lastSelectedAddress = req.body.selectedAddress;
    }
      req.session.lastPaymentMethod = 'razorpay';
      req.session.lastRazorpayAmount = amount;

    const order = await razorpay.orders.create(options);
    

    return res.json({
      success: true,
      order,
      key: process.env.RAZORPAY_KEY_ID
    });

  } catch (error) {

    console.error("createRazorpayOrder error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to create Razorpay order"
    });
  }
};

const verifyRazorpayPayment = async (req, res) => {

  try {

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    } = req.body;

    const generatedSignature = crypto
      .createHmac(
        "sha256",
        process.env.RAZORPAY_KEY_SECRET
      )
      .update(
        `${razorpay_order_id}|${razorpay_payment_id}`
      )
      .digest("hex");

    if (generatedSignature !== razorpay_signature) {

      return res.status(400).json({
        success: false,
        message: "Payment verification failed"
      });
    }

    return res.json({
      success: true,
      message: "Payment verified successfully"
    });

  } catch (error) {

    console.error("verifyRazorpayPayment error:", error);

    return res.status(500).json({
      success: false,
      message: "Verification failed"
    });
  }
};


const loadcheckout = async (req, res) => {
  try {

    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
      return res.redirect("/login");
    }

    const addresses = await Address
      .find({ user: userId })
      .sort({ isDefault: -1, createdAt: -1 });

    const cart = await Cart.findOne({ user: userId })
      .populate({
        path: "items.product",
        populate: { path: "category" }
      })
      .populate("coupon");

    // =========================
    // FETCH AVAILABLE COUPONS
    // =========================
    const coupons = await Coupon.find({
      isActive: true,
      expiryDate: { $gt: new Date() }
    }).sort({ createdAt: -1 });

    let cartTotalMrp = 0;
    let subtotal = 0;
    let formattedItems = [];
    let couponDiscount = 0;
    let appliedCouponCode = null;
    let shippingCost = 0;

    // =========================
    // EMPTY CART
    // =========================
    if (!cart || cart.items.length === 0) {

      return res.render("user/home/checkoutPage", {
        addresses,
        items: [],
        cartTotalMrp: 0,
        couponDiscount: 0,
        subtotal: 0,
        productDiscountTotal: 0,
        cartSubtotalAfterDiscount: 0,
        shippingCost: 0,
        gst: 0,
        finalPayable: 0,
        appliedCouponCode: null,
        coupons,
        razorpayKey: process.env.RAZORPAY_KEY_ID
      });
    }

    // =========================
    // FILTER INVALID ITEMS + CLAMP QUANTITY
    // =========================
    const stockMessages = [];

    for (const item of cart.items) {
      const product = item.product;

      if (!product || product.isDeleted || !product.isActive || product.isBlocked) continue;

      const variant = product.variants?.find(
        v => v._id.toString() === item.variant.toString()
      );

      if (!variant) continue;

      if (item.quantity > variant.stock) {
        if (variant.stock <= 0) {
          stockMessages.push(`"${product.name}" is now out of stock and was removed.`);
        } else {
          stockMessages.push(`"${product.name}" quantity was reduced from ${item.quantity} to ${variant.stock} (available stock).`);
          item.quantity = variant.stock;
          item._wasClamped = true;
        }
      }
    }

    cart.items = cart.items.filter(item => {
      const product = item.product;

      if (item._wasClamped) return true;

      return (
        product &&
        product.isActive &&
        !product.isDeleted &&
        !product.isBlocked &&
        product.variants?.some(
          v =>
            v._id.toString() === item.variant.toString() &&
            v.stock > 0
        )
      );
    });

    await cart.save();

    // =========================
    // BUILD ITEMS
    // =========================
    let productDiscountTotal = 0;
    formattedItems = cart.items.map(item => {

      const product = item.product;

      const variant = product.variants.find(
        v => v._id.toString() === item.variant.toString()
      );

      if (!variant) return null;

    const originalPrice = variant.price || 0;

    let productOffer = 0;
    if (product.offer?.isActive) {
      const now = new Date();
      const offerValid = 
        product.offer.startDate <= now && 
        product.offer.endDate >= now &&
        product.offer.discountValue > 0;
        
      if (offerValid && product.offer.discountType === 'percentage') {
        productOffer = product.offer.discountValue;
      }
    } else {
      productOffer = product.discount || 0;
    }
    const categoryOffer = product.category?.categoryOffer || 0;

    const bestOffer = Math.max(productOffer, categoryOffer);

    const discountedPrice =
      originalPrice - (originalPrice * bestOffer / 100);

    const price = Math.round(discountedPrice);

    const mrp = originalPrice;

    const savedAmount = originalPrice - price;

    productDiscountTotal += savedAmount * item.quantity;

    subtotal += price * item.quantity;
    cartTotalMrp += mrp * item.quantity;

      // SHIPPING
      const category = product.category;

      if (category?.shippingCharge) {
        shippingCost += category.shippingCharge * item.quantity;
      }

      const image = product.images?.length
        ? product.images[0]
        : "no-image.png";

      return {
      id: product._id,
      productId: product._id,
      variantId: variant._id,
      name: product.name,
      image,
      quantity: item.quantity,

      price,
      mrp,
      originalPrice: originalPrice, // <-- add this

      total: price * item.quantity,

      offerPercentage: bestOffer,
      hasOffer: bestOffer > 0,

      stock: variant.stock || 0,
      variant: variant.name || "Default"
    };

    }).filter(Boolean);

    // =========================
    // RECALCULATE COUPON
    // =========================
    if (
      cart.coupon &&
      cart.coupon.isActive &&
      new Date(cart.coupon.expiryDate) > new Date()
    ) {

      const coupon = cart.coupon;

      if (subtotal >= coupon.minPurchase) {

        if (coupon.discountType === "percentage") {

          couponDiscount =
            (subtotal * coupon.discountValue) / 100;

          if (coupon.maxDiscount) {
            couponDiscount = Math.min(
              couponDiscount,
              coupon.maxDiscount
            );
          }

        } else {

          couponDiscount = coupon.discountValue;
        }

        couponDiscount = Math.min(couponDiscount, subtotal);

        appliedCouponCode = coupon.code;

      } else {

        // REMOVE INVALID COUPON
        cart.coupon = null;
        cart.couponCode = null;
        cart.couponDiscount = 0;

        await cart.save();
      }
    }

    // SAVE UPDATED DISCOUNT
    cart.couponDiscount = couponDiscount;
    await cart.save();

    // =========================
    // FINAL TOTALS
    // =========================
    let cartSubtotalAfterDiscount = subtotal - couponDiscount;

    if (cartSubtotalAfterDiscount < 0) {
      cartSubtotalAfterDiscount = 0;
    }

    const gst = cartSubtotalAfterDiscount * 0.18;

    const finalPayable =
      cartSubtotalAfterDiscount +
      gst +
      shippingCost;

    res.render("user/home/checkoutPage", {
      addresses,
      items: formattedItems,
      cartTotalMrp,
      subtotal,
      couponDiscount,
      cartSubtotalAfterDiscount,
      shippingCost,
      gst,
      finalPayable,
      appliedCouponCode,
      coupons,
        productDiscountTotal,
      razorpayKey: process.env.RAZORPAY_KEY_ID,
      stockMessages
    });

  } catch (error) {

    console.error("loadcheckout error:", error);

    res.render("user/error/pageNotfound");
  }
};


export const saveCheckoutSession = async (req, res) => {
    try {
        const { selectedAddress, appliedCoupon } = req.body;
        req.session.lastSelectedAddress = selectedAddress;
        req.session.lastAppliedCoupon = appliedCoupon || null;
        req.session.lastPaymentMethod = 'razorpay';
        return res.json({ success: true });
    } catch (err) {
        return res.json({ success: false });
    }
};

export const getOrCreateWallet = async (userId) => {
  let wallet = await Wallet.findOne({ user: userId });

  if (!wallet) {
    wallet = await Wallet.create({
      user: userId,
      balance: 0,
      transactions: []
    });
  }

  return wallet;
};

export const creditWallet = async (userId, amount, description, orderId = null) => {
  const wallet = await getOrCreateWallet(userId);

  const creditAmount = Number(amount);

  if (isNaN(creditAmount) || creditAmount <= 0) {
    throw new Error('Invalid credit amount');
  }

  wallet.balance = Number(wallet.balance) + creditAmount;

  wallet.transactions.push({
    type: 'credit',
    amount: creditAmount,
    description,
    orderId,
    balanceAfter: wallet.balance
  });

  await wallet.save();
  return wallet;
};

export const debitWallet = async (userId, amount, description, orderId = null) => {
  const wallet = await getOrCreateWallet(userId);

  const debitAmount = Number(amount);

  if (isNaN(debitAmount) || debitAmount <= 0) {
    throw new Error('Invalid debit amount');
  }

  if (wallet.balance < debitAmount) {
    throw new Error('Insufficient wallet balance');
  }

  wallet.balance = Number(wallet.balance) - debitAmount;

  wallet.transactions.push({
    type: 'debit',
    amount: debitAmount,
    description,
    orderId,
    balanceAfter: wallet.balance
  });

  await wallet.save();
  return wallet;
};

const getWalletPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const wallet = await getOrCreateWallet(userId);

    const transactions = wallet.transactions
      ? [...wallet.transactions].reverse()
      : [];

    res.render('user/home/wallet', {
      wallet,
      transactions
    });
  } catch (error) {
    console.error('getWalletPage error:', error);
    res.render('user/error/pageNotfound');
  }
};

const getWalletBalance = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const wallet = await getOrCreateWallet(userId);

    res.json({
      success: true,
      balance: wallet.balance
    });
  } catch (error) {
    console.error('getWalletBalance error:', error);
    res.json({
      success: false,
      message: 'Could not fetch balance'
    });
  }
};



const placeOrder = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const { selectedAddress, paymentMethod, appliedCoupon } = req.body;
    let couponDiscount = 0;
    let appliedCouponCode = null;

    if (!selectedAddress) {
      req.flash("error", "Please select a shipping address");
      return res.redirect("/checkout");
    }

    if (!paymentMethod) {
      req.flash("error", "Please select a payment method");
      return res.redirect("/checkout");
    }

    const address = await Address.findOne({ _id: selectedAddress, user: userId });
    if (!address) {
      req.flash("error", "Invalid address selected");
      return res.redirect("/checkout");
    }

    const cart = await Cart.findOne({ user: userId })
      .populate({
        path: "items.product",
        populate: { path: "category" }
      });

    if (!cart || cart.items.length === 0) {
      req.flash("error", "Your cart is empty");
      return res.redirect("/cart");
    }

    let subtotal = 0;
    let shippingCost = 0;
    const orderItems = [];

    for (const item of cart.items) {
      const product = item.product;

      const variant = product.variants.find(
        v => v._id.toString() === item.variant.toString()
      );

      if (!variant) {
        req.flash("error", "Product variant not found");
        return res.redirect("/cart");
      }

      if (!product || product.isDeleted || !product.isActive) {
        req.flash("error", `"${product?.name}" is no longer available`);
        return res.redirect("/cart");
      }

      if (item.quantity > variant.stock) {
        req.flash("error", `Only ${variant.stock} unit(s) available`);
        return res.redirect("/cart");
      }

      const originalPrice = variant.price || 0;

     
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
      const price = Math.round(originalPrice - (originalPrice * bestOffer / 100));

      subtotal += price * item.quantity;

      const category = product.category;
      if (category?.shippingCharge) {
        shippingCost += category.shippingCharge;
      }

      orderItems.push({
        product: product._id,
        quantity: item.quantity,
        price,                        
        originalPrice,                
        offerPercentage: bestOffer,   
        variantName: variant.name || "Default",
        variantId: variant._id
      });
    }

    const finalCouponCode =
      req.session.appliedCoupon?.code ||
      appliedCoupon ||
      null;

    if (finalCouponCode) {
      const coupon = await Coupon.findOne({
        code: finalCouponCode.toUpperCase(),
        isActive: true
      });

      if (
        coupon &&
        coupon.expiryDate > new Date() &&
        subtotal >= coupon.minPurchase
      ) {
        const overGlobalLimit = coupon.maxUsage > 0 && coupon.usedCount >= coupon.maxUsage;
        const userUsage = coupon.usedBy.find(
          u => u.user.toString() === userId.toString()
        );
        const overUserLimit = userUsage && userUsage.count >= coupon.usagePerUser;

        if (!overGlobalLimit && !overUserLimit) {
          appliedCouponCode = coupon.code;

          if (coupon.discountType === "percentage") {
            couponDiscount = (subtotal * coupon.discountValue) / 100;
            if (coupon.maxDiscount) {
              couponDiscount = Math.min(couponDiscount, coupon.maxDiscount);
            }
          } else {
            couponDiscount = coupon.discountValue;
          }

          couponDiscount = Math.min(couponDiscount, subtotal);

          coupon.usedCount += 1;
          if (userUsage) {
            userUsage.count += 1;
          } else {
            coupon.usedBy.push({ user: userId, count: 1 });
          }
          await coupon.save();
        }
      }
    }

    req.session.appliedCoupon = null;

    const subtotalAfterDiscount = subtotal - couponDiscount;
    const gstAmount = subtotalAfterDiscount * 0.18;
    const totalAmount = subtotalAfterDiscount + gstAmount + shippingCost;

    const orderCount = await Order.countDocuments();
    const orderId = `ZF-${String(orderCount + 1).padStart(6, "0")}`;

    // ===============================
    // 💳 WALLET PAYMENT
    // ===============================
    let paymentStatus = 'Pending';

    if (paymentMethod === 'wallet') {
      try {
        // just check balance first, don't debit yet
        const wallet = await getOrCreateWallet(userId);
        if (wallet.balance < totalAmount) {
          req.flash('error', 'Insufficient wallet balance');
          return res.redirect('/checkout');
        }
      } catch (err) {
        req.flash('error', 'Wallet check failed');
        return res.redirect('/checkout');
      }
      paymentStatus = 'Processing';
    }

    // ===============================
    // ORDER CREATION
    // ===============================
    const newOrder = new Order({
      user: userId,
      orderId,
      items: orderItems.map(item => ({
        product: item.product,
        variantId: item.variantId,       
        variantName: item.variantName, 
        quantity: item.quantity,
        price: item.price,
        originalPrice: item.originalPrice,       
        offerPercentage: item.offerPercentage,   
        status: 'Active'
      })),
      address: selectedAddress,
      paymentMethod,
      totalAmount,
      status: paymentStatus,
      appliedCoupon: appliedCouponCode,
      couponDiscount,
      subtotal,
      gstAmount,
      shippingCost
    });

    await newOrder.save();

    // Debit wallet AFTER order is saved so we have the real orderId
    if (paymentMethod === 'wallet') {
      await debitWallet(
        userId,
        totalAmount,
        `Payment for order #${orderId}`,
        newOrder._id
      );
    }

    // Referral reward on first order
    const orderCount2 = await Order.countDocuments({ user: userId });
    if (orderCount2 === 1) {
      const user = await User.findById(userId);
      if (user?.referredBy) {
        const REFERRAL_REWARD = 100;

        await creditWallet(
          user.referredBy,
          REFERRAL_REWARD,
          `Referral reward — ${user.username} placed their first order`,
          newOrder._id
        );

        await creditWallet(
          userId,
          REFERRAL_REWARD,
          'Welcome bonus — referral reward',
          newOrder._id
        );
      }
    }

    for (const item of cart.items) {
      await Product.updateOne(
        { _id: item.product._id, 'variants._id': item.variant },
        { $inc: { 'variants.$.stock': -item.quantity } }
      );
    }

    await Cart.findOneAndDelete({ user: userId });

    return res.redirect(`/order-success/${newOrder._id}`);

  } catch (error) {
    console.error("placeOrder error:", error);
    req.flash("error", "Something went wrong.");
    return res.redirect("/checkout");
  }
};
 
const orderSuccess = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;
 
    const order = await Order.findOne({ _id: id, user: userId })
      .populate("address")
      .populate("items.product");
 
    if (!order) return res.redirect("/orders");
 
    res.render("user/home/order-success", { order });
 
  } catch (error) {
    console.error("orderSuccess error:", error);
    res.render("user/error/pageNotfound");
  }
};
 

const orderFailed = async (req, res) => {
  try {
    const error = {
      code: req.query.code || 'PAYMENT_FAILED',
      message: req.query.message || 'Payment processing failed. Please try again.',
      transactionId: req.query.transactionId || 'N/A'
    };
    res.render("user/home/order-failed", { 
        error, 
        retryAmount: req.session.lastRazorpayAmount || 0,
        lastSelectedAddress: req.session.lastSelectedAddress || '',
        lastAppliedCoupon: req.session.lastAppliedCoupon || ''
    });
  } catch (err) {
    res.render("user/error/pageNotfound");
  }
};
 
 
const getOrders = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const search = req.query.search?.trim() || "";
    const page   = parseInt(req.query.page) || 1;
    const limit  = 6;
 
    const matchQuery = { user: new mongoose.Types.ObjectId(userId) };
 
    if (search) {
      matchQuery.orderId = { $regex: search, $options: "i" };
    }
 
    const total  = await Order.countDocuments(matchQuery);
    const orders = await Order.find(matchQuery)
      .populate("items.product")
      .populate("address")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();


      for (let order of orders) {
        const refund = await Refund.findOne({ order: order._id }).lean();
        order.refund = refund || null;

        order.adminStatus = refund?.status || '';
      }
 
    res.render("user/home/orders", {
      orders,
      search,
      currentPage : page,
      totalPages  : Math.ceil(total / limit)
    });
 
  } catch (error) {
    console.error("getOrders error:", error);
    res.render("user/error/pageNotfound");
  }
};
 
 
const getOrderDetail = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;
 
    const order = await Order.findOne({ _id: id, user: userId })
      .populate("items.product")
      .populate("address");
 
    if (!order) return res.redirect("/orders");

    const refund = await Refund.findOne({ order: order._id });

    res.render("user/home/order-detail", { order, refund }); // pass refund
 
  } catch (error) {
    console.error("getOrderDetail error:", error);
    res.render("user/error/pageNotfound");
  }
};

export const cancelOrderItem = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id, itemId } = req.params; // id = order id, itemId = product id of the item
    const reason = req.body?.reason || "";

    const order = await Order.findOne({ _id: id, user: userId });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (!["Pending", "Processing", "Paid"].includes(order.status)) {
      return res.status(400).json({ success: false, message: 'Order cannot be modified at this stage' });
    }

    const item = order.items.find(
      i => i.product.toString() === itemId && i.status !== "Cancelled"
    );

    if (!item) {
      return res.status(404).json({ success: false, message: 'Item not found or already cancelled' });
    }

    const activeItems = order.items.filter(i => i.status !== "Cancelled");
    if (activeItems.length === 1) {
      return res.status(400).json({
        success: false,
        message: 'This is the last active item. Please cancel the entire order instead.'
      });
    }

    await Product.findOneAndUpdate(
      { _id: item.product, 'variants._id': item.variantId },
      { $inc: { 'variants.$.stock': item.quantity } }
    );

    item.status = "Cancelled";
    item.cancellationReason = reason;

    const itemSubtotal = item.price * item.quantity;
    const gstRate = order.subtotal > 0 ? order.gstAmount / order.subtotal : 0;
    const itemGst = itemSubtotal * gstRate;
    const itemRefund = Math.round(itemSubtotal + itemGst);

    order.subtotal -= itemSubtotal;
    order.gstAmount -= itemGst;
    order.totalAmount -= itemRefund;

    await order.save();

    const refundEligible =
      order.paymentMethod === 'wallet' || order.paymentMethod === 'razorpay';

    if (refundEligible && itemRefund > 0) {
      const wallet = await Wallet.findOneAndUpdate(
        { user: userId },
        { $inc: { balance: itemRefund } },
        { new: true, upsert: true }
      );

      wallet.transactions.push({
        type: 'credit',
        amount: itemRefund,
        description: `Refund for cancelled item in order #${order.orderId}`,
        orderId: order._id,
        balanceAfter: wallet.balance
      });

      await wallet.save();
    }

    return res.json({
      success: true,
      message: refundEligible
        ? `Item cancelled. ₹${itemRefund.toLocaleString('en-IN')} refunded to your wallet.`
        : 'Item cancelled successfully'
    });

  } catch (error) {
    console.error("cancelOrderItem error:", error);
    return res.status(500).json({ success: false, message: 'Something went wrong' });
  }
};
 
 
const cancelOrder = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;
    const reason = req.body?.reason || "";

    const order = await Order.findOne({ _id: id, user: userId });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    
    if (!["Pending", "Processing", "Paid"].includes(order.status)) {
      return res.status(400).json({ success: false, message: 'Order cannot be cancelled at this stage' });
    }

    
    const refundEligible =
      order.paymentMethod === 'wallet' ||
      order.paymentMethod === 'razorpay';

    // Restore stock
    for (const item of order.items) {
      if (item.status !== "Cancelled") {
        await Product.findOneAndUpdate(
          { _id: item.product, 'variants._id': item.variantId },
          { $inc: { 'variants.$.stock': item.quantity } }
        );
        item.status = "Cancelled";
        item.cancellationReason = reason;
      }
    }

    order.status = "Cancelled";
    order.cancellationReason = reason;
    await order.save();
   
    if (refundEligible && order.totalAmount > 0) {
      const wallet = await Wallet.findOneAndUpdate(
        { user: userId },
        { $inc: { balance: order.totalAmount } },
        { new: true, upsert: true }
      );

      wallet.transactions.push({
        type: 'credit',
        amount: order.totalAmount,
        description: `Refund for cancelled order #${order.orderId}`,
        orderId: order._id,
        balanceAfter: wallet.balance
      });

      await wallet.save();
    }

    return res.json({
      success: true,
      message: refundEligible
        ? `Order cancelled. ₹${order.totalAmount.toLocaleString('en-IN')} refunded to your wallet.`
        : 'Order cancelled successfully'
    });

  } catch (error) {
    console.error("cancelOrder error:", error);
    return res.status(500).json({ success: false, message: 'Something went wrong' });
  }
};
 
 
const returnOrder = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;
    const { reason, comments } = req.body;

    if (!reason || !reason.trim()) {
      return res.json({ success: false, message: "Please select a return reason." });
    }

    const order = await Order.findOne({ _id: id, user: userId })
      .populate("items.product");

    if (!order) {
      return res.json({ success: false, message: "Order not found." });
    }

    if (order.status !== "Delivered") {
      return res.json({ success: false, message: "Only delivered orders can be returned." });
    }

    if (order.status === "Return Requested" || order.status === "Returned") {
      return res.json({ success: false, message: "Return already requested." });
    }

    const fullReason = comments?.trim()
      ? `${reason.trim()} - ${comments.trim()}`
      : reason.trim();

    order.status = "Return Requested";
    order.returnReason = fullReason;
    await order.save();

    for (const item of order.items) {
      const productId = item.product?._id || item.product;
      if (!productId) continue;

      const existingRefund = await Refund.findOne({
        order: order._id,
        product: productId
      });
      if (existingRefund) continue;

      await Refund.create({
        order: order._id,
        user: userId,
        product: productId,
        orderId: order.orderId,
        productName: item.product?.name || "Product",
        productImage: item.product?.images?.[0] || "",
        amount: item.price * item.quantity,
        reason: fullReason,
        status: "Requested"
      });
    }

    return res.json({ success: true });

  } catch (error) {
    console.error("returnOrder error:", error);
    return res.json({ success: false, message: "Something went wrong." });
  }
};
 
const downloadInvoice = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;

    const order = await Order.findOne({ _id: id, user: userId })
      .populate("items.product")
      .populate("address")
      .populate("user");

    if (!order) return res.redirect("/orders");

    const PDFDocument = (await import("pdfkit")).default;
    const doc = new PDFDocument({ margin: 50, size: "A4" });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="ZFocus-Invoice-${order._id}.pdf"`
    );

    doc.pipe(res);

    // ===== HEADER =====
    doc.rect(0, 0, 595, 90).fill("#0a0a0a");

    doc.fillColor("#D4AF37")
      .fontSize(22)
      .font("Helvetica-Bold")
      .text("Z-FOCUS", 50, 30);

    doc.fillColor("#ffffff")
      .fontSize(10)
      .font("Helvetica")
      .text("Premium Camera Equipment", 50, 55);

    // ===== INVOICE META =====
    doc.fillColor("#000")
      .fontSize(18)
      .font("Helvetica-Bold")
      .text("INVOICE", 50, 110);

    doc.fontSize(10)
      .font("Helvetica")
      .fillColor("#444")
      .text(`Order ID : ${order.orderId}`, 50, 138)
      .text(
        `Date     : ${new Date(order.createdAt).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}`,
        50,
        153
      )
      .text(`Status   : ${order.status}`, 50, 168)
      .text(`Payment  : ${order.paymentMethod.toUpperCase()}`, 50, 183);

    // ===== SHIP TO =====
    doc.fontSize(11)
      .font("Helvetica-Bold")
      .fillColor("#b8960c")
      .text("Ship To", 350, 138);

    if (order.address) {
      doc.fontSize(10)
        .font("Helvetica")
        .fillColor("#333")
        .text(order.address.fullName, 350, 155)
        .text(order.address.street, 350, 170)
        .text(
          `${order.address.city}, ${order.address.state} – ${order.address.pincode}`,
          350,
          185
        )
        .text(order.address.phone, 350, 200);
    }

    // ===== BILL TO =====
    doc.fontSize(11)
      .font("Helvetica-Bold")
      .fillColor("#b8960c")
      .text("Bill To", 50, 210);

    doc.fontSize(10)
      .font("Helvetica")
      .fillColor("#333")
      .text(order.user?.name || "Customer", 50, 225)
      .text(order.user?.email || "", 50, 240);

    // ===== TABLE HEADER =====
    const tableTop = 270;

    doc.moveTo(50, tableTop - 5).lineTo(545, tableTop - 5).stroke("#aaa");

    doc.fontSize(10)
      .font("Helvetica-Bold")
      .fillColor("#b8960c")
      .text("Product", 50, tableTop)
      .text("Qty", 360, tableTop, { width: 60, align: "center" })
      .text("Price", 420, tableTop, { width: 70, align: "right" })
      .text("Total", 490, tableTop, { width: 55, align: "right" });

    doc.moveTo(50, tableTop + 18).lineTo(545, tableTop + 18).stroke("#aaa");

    // ===== TABLE ROWS =====
    let y = tableTop + 28;

    for (const item of order.items) {
      const name = item.product?.name || "Product";
      const price = item.price;
      const total = price * item.quantity;

      doc.fontSize(10)
        .font("Helvetica")
        .fillColor("#222")
        .text(name, 50, y, { width: 300 })
        .text(String(item.quantity), 360, y, { width: 60, align: "center" })
        .text(`Rs.${price.toLocaleString("en-IN")}`, 420, y, {
          width: 70,
          align: "right",
        })
        .text(`Rs.${total.toLocaleString("en-IN")}`, 490, y, {
          width: 55,
          align: "right",
        });

      y += 22;
    }

    doc.moveTo(50, y + 5).lineTo(545, y + 5).stroke("#aaa");

    // ===== ITEM COUNT =====
    doc.fontSize(10)
      .fillColor("#555")
      .text(`Total Items: ${order.items.length}`, 50, y + 15);

    // ===== PRICE BREAKDOWN =====
    y += 40;

    doc.fontSize(10)
      .font("Helvetica")
      .fillColor("#333")
      .text("Subtotal", 360, y)
      .text(`Rs.${order.subtotal.toLocaleString("en-IN")}`, 490, y, {
        align: "right",
      });

    y += 18;

    if (order.couponDiscount > 0) {
      doc.text("Coupon Discount", 360, y).text(
        `- Rs.${order.couponDiscount.toLocaleString("en-IN")}`,
        490,
        y,
        { align: "right" }
      );
      y += 18;
    }

    doc.text("GST (18%)", 360, y).text(
      `Rs.${order.gstAmount.toLocaleString("en-IN")}`,
      490,
      y,
      { align: "right" }
    );

    y += 18;

    doc.text("Shipping", 360, y).text(
      order.shippingCost > 0
        ? `Rs.${order.shippingCost.toLocaleString("en-IN")}`
        : "FREE",
      490,
      y,
      { align: "right" }
    );

    y += 22;

    // ===== FINAL TOTAL =====
    doc.fontSize(12)
      .font("Helvetica-Bold")
      .fillColor("#000")
      .text("Total Amount", 360, y)
      .text(`Rs.${order.totalAmount.toLocaleString("en-IN")}`, 490, y, {
        align: "right",
      });

    // ===== FOOTER =====
    doc.fontSize(9)
      .font("Helvetica")
      .fillColor("#888")
      .text("Thank you for shopping with Z-FOCUS.", 50, 750, {
        align: "center",
      })
      .text("support@zfocus.com  |  www.zfocus.com", 50, 763, {
        align: "center",
      });

    doc.end();
  } catch (error) {
    console.error("downloadInvoice error:", error);
    res.redirect("/orders");
  }
};



export const getNavbarCounts = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const cart = await Cart.findOne({ user: userId });
    const wishlist = await Wishlist.findOne({ user: userId });

    res.json({
      cartCount: cart?.items.length || 0,
      wishlistCount: wishlist?.products.length || 0
    });
  } catch (error) {
    console.log("Navbar count error:", error);
    res.json({ cartCount: 0, wishlistCount: 0 });
  }
};


export const loadCollection = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 12; // Products per page
    const { category } = req.query;

    // Build query
    let query = {
      isDeleted: false,
      isActive: true
    };

    // Category filter (optional)
    if (category && category !== 'all') {
      query.category = new mongoose.Types.ObjectId(category);
    }

    // Get total count for pagination
    const totalProducts = await Product.countDocuments(query);
    const totalPages = Math.ceil(totalProducts / limit);
    
    // Get products with pagination
    const products = await Product.find(query)
      .populate("category")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    // Transform products for display
    const transformedProducts = products.map(product => {
      const firstVariant = product.variants?.[0] || null;
      const discountPercent = firstVariant && firstVariant.mrp && firstVariant.mrp > firstVariant.price
        ? Math.round(((firstVariant.mrp - firstVariant.price) / firstVariant.mrp) * 100)
        : 0;

      return {
        ...product,
        salePrice: firstVariant ? firstVariant.price : 0,
        regularPrice: firstVariant ? firstVariant.mrp : firstVariant?.price || 0,
        discountPercent: discountPercent,
        stock: firstVariant?.stock || 0,
        inStock: (firstVariant?.stock || 0) > 0,
        primaryImage: product.images?.[0] || 'product-placeholder.png'
      };
    });

  
    const categories = await Category.find({ 
      isDeleted: false, 
      isActive: true 
    }).sort({ name: 1 }).lean();

    res.render("user/home/collection", {
      products: transformedProducts,
      categories: categories,
      currentPage: page,
      totalPages,
      totalProducts,
      selectedCategory: category || 'all'
    });

  } catch (error) {
    console.error("Collection Load Error:", error);
    res.status(500).render("user/error/pageNotfound", {
      message: "Error loading collection"
    });
  }
};


export const aboutPage = async (req,res)=>{
  try{
    res.render('user/home/About')
  }catch(error){
    console.error(error);
  }
}

export const ContactPage = async (req,res)=>{
  try{
    res.render('user/home/contact')
  }catch(error){
    console.error(error);
  }
}

export const submitContact = async (req,res)=>{
  try{

    const {name , email , phone , subject , message } = req.body;

    await Contact.create({
      name,
      email,
      phone,
      subject,
      message
    });

    res.status(200).json({
      success: true,
      message: "Message sent successfully"
    });

  }catch(error){
    console.log(error);
    res.status(500).json({
      success: false,
      message: "Something went Wrong"
    });
  }
};

export const generateReferralCode = async (userId, username) => {
    try {
        const code = await generateRefCode(username);
        await User.findByIdAndUpdate(userId, { referralCode: code });
        return code;
    } catch (error) {
        console.error('Error generating referral code:', error);
        return null;
    }
};

// Apply referral code (when user enters someone's code)
export const applyReferralCode = async (req, res) => {
    try {
        const { referralCode, userId } = req.body;
        
        if (!referralCode || !userId) {
            return res.status(400).json({ success: false, message: 'Missing required fields' });
        }
        
        const currentUser = await User.findById(userId);
        
        // Check if user already applied a referral
        if (currentUser.hasAppliedReferral) {
            return res.status(400).json({ success: false, message: 'You have already applied a referral code' });
        }
        
        // Check if user is trying to use their own code
        if (currentUser.referralCode === referralCode.toUpperCase()) {
            return res.status(400).json({ success: false, message: 'You cannot use your own referral code' });
        }
        
        // Find the referrer (who owns this code)
        const referrer = await User.findOne({ referralCode: referralCode.toUpperCase() });
        
        if (!referrer) {
            return res.status(404).json({ success: false, message: 'Invalid referral code' });
        }
        
        // Apply referral
       currentUser.referredBy = referrer._id;
        currentUser.hasAppliedReferral = true;
        await currentUser.save();

        console.log('About to credit wallets...'); // ADD
        await creditWallet(currentUser._id, 200, 'Welcome bonus - referral code applied');
        await creditWallet(referrer._id, 500, `Referral bonus - ${currentUser.username} joined using your code`);
        console.log('Wallets credited.'); // ADD
        // ✅ Update referrer count
        referrer.referredCount += 1;
        await referrer.save();
        
        return res.status(200).json({ 
            success: true, 
            message: 'Referral code applied successfully! ₹200 added to your wallet.' 
        });
        
    } catch (error) {
        console.error('Error applying referral:', error);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
};

// Get user referral stats
export const getReferralStats = async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('referralCode referralBalance referredCount');
        return res.json({ success: true, data: user });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Server error' });
    }
};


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
    const averageRating = totalReviews > 0
      ? (allReviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews).toFixed(1)
      : 0;

    // Rating breakdown
    const ratingBreakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    allReviews.forEach(r => { ratingBreakdown[r.rating]++; });

    // Stats
    const withPhotos = 0; // extend later if you add photo uploads
    const recommendedPercent = totalReviews > 0
      ? Math.round((allReviews.filter(r => r.rating >= 4).length / totalReviews) * 100)
      : 0;

    const products = await Product.find({ isDeleted: false, isActive: true })
      .select('name')
      .lean();

    res.render('user/home/reviews', {
      reviews,
      totalReviews,
      averageRating,
      ratingBreakdown,
      withPhotos,
      recommendedPercent,
      products,
      currentPage: page,
      totalPages: Math.ceil(totalReviews / limit),
      userLoggedIn: !!userId
    });

  } catch (error) {
    console.error('getReviewsPage error:', error);
    res.render('user/error/pageNotfound');
  }
};

export const submitReview = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Please login to submit a review' });
    }

    const { rating, title, content, productId } = req.body;

    if (!rating || !title || !content) {
      return res.json({ success: false, message: 'Rating, title and content are required' });
    }

    if (rating < 1 || rating > 5) {
      return res.json({ success: false, message: 'Invalid rating' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.json({ success: false, message: 'User not found' });
    }

    let productName = '';
    if (productId) {
      const product = await Product.findById(productId).select('name');
      if (product) productName = product.name;
    }

    await Review.create({
      user: userId,
      userName: user.username || user.fullname || 'Anonymous',
      product: productId || null,
      productName,
      rating,
      title,
      content
    });

    return res.json({ success: true });

  } catch (error) {
    console.error('submitReview error:', error);
    return res.json({ success: false, message: 'Something went wrong' });
  }
};

export const markHelpful = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    const { id } = req.params;

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Please login' });
    }

    const review = await Review.findById(id);
    if (!review) {
      return res.json({ success: false, message: 'Review not found' });
    }

    // Prevent double voting
    const alreadyMarked = review.helpfulBy.some(
      uid => uid.toString() === userId.toString()
    );

    if (alreadyMarked) {
      return res.json({ success: false, message: 'Already marked as helpful' });
    }

    review.helpfulCount += 1;
    review.helpfulBy.push(userId);
    await review.save();

    return res.json({ success: true, helpfulCount: review.helpfulCount });

  } catch (error) {
    console.error('markHelpful error:', error);
    return res.json({ success: false, message: 'Something went wrong' });
  }
};



export {
  getHomePage,
  getProfilePage,
  getEditProfile,
  editProfile,
  loadVerify,
  verifyProfileOtp,
  verifyProfileEmail,
  resentOtp,
  loadchangePassword,
  changePassword,
  loadAddress,
  loadAddaddress,
  validatePincode,
  addAddress,
  checkDuplicateAddress,
  loadEditAddress,
  editAddress,
  deleteAddress,
  loadShopPage,
  filterShopProducts,
  loadProductDetails,
  addToCart,
  getCartPage,
  updateCartQuantity,
  removeCart,
  getWishlistPage,
  clearWishlist,
  toggleWishlist,
  addAllToCart,
  applyCoupon,
  getWalletPage,
  getWalletBalance,
  loadcheckout,
  createRazorpayOrder,
  verifyRazorpayPayment,
  placeOrder,
  orderSuccess,
  orderFailed,
  getOrders,
  getOrderDetail,
  cancelOrder,
  returnOrder,
  downloadInvoice,
  verifyChangePassword,
  loadChangeVerify ,
  resendChangeOtp
};

