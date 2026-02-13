import User from '../../models/userschema.js'
import generateOtp from '../../utils/generateOtp.js';
import { UserOtp } from '../../models/userschema.js';
import { sendOtpEmail } from '../../utils/sendOtpEmail.js';
import * as service from '../../service/user/auth.service.js'
import handleError from '../../utils/handleError.js';
import addressModel from '../../models/Address.js';
import fetch from "node-fetch";
import bcrypt from 'bcrypt';
import checkPincode from '../../utils/checkPincode.js';
import Address from '../../models/Address.js';


export const getProfilePage = async (req, res) => {
  try {
    const userId = req.session.user?.id;
    
    let user;

    if (!userId) {
      return res.redirect('/login');
    }
   
    // Support both Passport (Google) and session auth
    if (req.user) {
      user = req.user;
    } else if (req.session.user) {
      user = await User.findById(userId);
    }
    
    if (!user) {
      req.flash('error', 'Please login first');
      return res.redirect('/login');
    }

    res.render('user/home/profile', {
      user: user,
      username: user.username,
      email: user.email
    });
  } catch (error) {
    console.error('Profile page error:', error);
    res.render('user/error/pageNotfound');
  }
};


export const getEditProfile = async (req,res) => {
    try{
        const user = await User.findById(req.session.user.id);

        res.render('user/home/edit', {
          user
        })
    }catch(error){
        res.render('user/error/pageNotfound');
    }
}


export const editProfile = async (req, res) => {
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
         email: newEmail
      })

      console.log("Sending OTP to new email:", email);

      req.session.userId = user._id;
      await service.createOtp(user._id,newEmail);

      req.flash('success', `OTP sent to ${email}. Please verify to update your profile.`);
      return res.render('user/Home/email-verify');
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



export const loadVerify = async (req,res) => {
  try{
    res.render('/user/Home/email-verify');
  }catch(error){
      res.render('user/error/pageNotfound');
  }
}




export const verifyProfileOtp = async (req, res) => {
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


export const verifyProfileEmail = async (req,res) => {
  try{
    
    const{ otp } = req.body;
    const userId = req.session.userId;
  
    const result = await service.verifyEmailChanged(userId,otp);
  
    if(!result.success){
      req.flash('error',result.message);
      return res.redirect('/verify-profile-otp');
    }

    const user = await User.findById(userId);
    if (!user || !user.pendingEmail) {
      req.flash('error', 'No pending email found');
      return res.redirect('/edit');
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

export const loadchangePassword = async (req,res) => {
    try{
        res.render('user/home/reset');
    }catch(error){
        res.render('user/error/pageNotfound');
    }
}

export const changePassword = async (req,res) => {
  try{

    const { currentPassword, newPassword, confirmPassword } = req.body;
    const userId = req.session.user.id;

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

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await User.findByIdAndUpdate(userId, {
      password: hashedPassword
    });

    req.flash('success', 'Password changed successfully!');
    res.redirect('/login');

  }catch(error){
    console.error('Change password error:', error);
    req.flash('error', 'An error occurred while changing password. Please try again.');
    res.redirect('/change');
  }
}

export const loadAddress = async (req,res) => {
    try{

      const userId = req.session.user?.id || req.user?._id;

      if(!userId){
        res.redirect('/login');
      }

      const address =  await addressModel.find({user:userId})
      
       const addresses = await addressModel
      .find({ user: userId })
      .sort({ isDefault: -1, createdAt: -1 });

      res.render('user/home/address', {
        addresses
      });

    }catch(error){
      console.log(error);
        res.render('user/error/pageNotfound');
    }
}


export const loadAddaddress = async (req,res) => {
  try{
    res.render('user/home/add-address');
  }catch(error){
     res.render('user/error/pageNotfound');
  }
}

export const validatePincode = async (req, res) => {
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

export const addAddress = async (req, res) => {
  try {
    const {label, fullName, phone, street, city, state, pincode, country, isDefault} = req.body;

    if (!fullName || !phone || !street || !city || !state || !pincode || !country || !label) {
      req.flash('error', 'All fields are required');
      console.log('Hi')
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

    if (isDefault) {
      await addressModel.updateMany(
        {user: userId},
        {$set: {isDefault: false}}
      );
    }
    if (phone) {
    const phoneRegex = /^(?:\+91|0)?[6-9]\d{9}$/;

      if (!phoneRegex.test(phone)) {
        req.flash('error', 'Please enter a valid phone number');
        return res.redirect('/edit');
      }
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
    res.redirect('/address');
  } catch (error) {
    console.error('Add address error:', error);
    req.flash('error', 'Failed to add address');
    res.redirect("/add-address");
  }
};

export const loadEditAddress = async (req,res) => {
  try{ 
    const {id} = req.params;
    const userId = req.session.user?.id || req.user?._id;
    
    const address = await Address.findOne({
      _id: id,
      user: userId
    });

    if(!address){
      return redirect('/address');
    }

    res.render('user/home/edit-address',{ address })

  }catch(error){
    console.log(error)
    res.render('user/error/pageNotfound');
  }
}

export const editAddress = async (req, res) => {
  try {
    const { id } = req.params;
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

    // 🔥 ALWAYS validate pincode on backend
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
    res.redirect("/address");

  } catch (error) {
    console.error("Edit address error:", error);
    res.redirect("/address");
  }
};


export const deleteAddress = async (req,res) => {
  try{

    const {id} = req.params;

    const userId = req.session.user?.id || req.user?._id;
    if(!userId){
      return res.redirect('/login');
    }

    const address = await Address.findOne({
      _id: id,
      user: userId
    })

    if(!address){
      req.flash("error", "Address not found");
      return res.redirect("/address");
    }

    const wasDefault = address.isDefault;

    await Address.deleteOne({ _id: id });

    if (wasDefault) {
      const anotherAddress = await Address.findOne({ user: userId });
      if (anotherAddress) {
        anotherAddress.isDefault = true;
        await anotherAddress.save();
      }
    }

    req.flash("success", "Address deleted successfully");
    res.redirect("/address");

  }catch(error){

    console.error("Delete address error:", error);
    req.flash("error", "Failed to delete address");
    res.redirect("/address");

  }
}


