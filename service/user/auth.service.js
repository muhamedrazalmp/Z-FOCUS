import bcrypt from 'bcrypt';
import User from '../../models/userschema.js';
import UserOtp from '../../models/UserOtp.js';
import { sendOtpEmail } from '../../utils/sendOtpEmail.js';
import generateOtp from '../../utils/generateOtp.js';

// ===== LOGIN =====
export const validateLogin = async (email, password) => {
  const user = await User.findOne({ email });
  if (!user || !user.password) return null;

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) return null;

  return user;
};

// ===== SIGNUP =====
export const createUser = async (username, email, password) => {
  const hashedPassword = await bcrypt.hash(password, 8);
  const newUser = new User({ username, email, password: hashedPassword });
  await newUser.save();
  return newUser;
};

// ===== OTP =====
export const createOtp = async (userId, email) => {
  const otp = generateOtp();
  await UserOtp.deleteMany({user: userId });
  await UserOtp.create({
    user: userId,
    otp,
    pendingEmail : email,
    expiresAt: new Date(Date.now() + 1 * 60 * 1000)
  });
  await sendOtpEmail(email, otp);
};

export const verifyOtp = async (userId, otp) => {
  const otpData = await UserOtp.findOne({ user: userId });
  if (!otpData) return false;

  if (otpData.otp == otp && otpData.expiresAt > Date.now()) {
    await User.findByIdAndUpdate(userId, { isEmailVerified: true });

     await UserOtp.deleteMany({ user: userId });

    return true;
  }

  return false;
};

export const verifyEmailChanged = async (userId, otp) => {
  if (!userId || !otp) {
    return { success: false, message: 'Invalid request' };
  }

  const record = await UserOtp.findOne({
    user: userId,
    otp,
    used: false,
    expiresAt: { $gt: Date.now() }
  });

  if (!record) {
    return { success: false, message: 'Invalid or expired OTP' };
  }

  // 🔒 lock OTP so it cannot be reused
  record.used = true;
  await record.save();

  return { success: true, email: record.pendingEmail };
};


// ===== RESEND OTP =====
export const resendOtpForUser = async (userId) => {
  const user = await User.findById(userId);
  if (!user) return null;

  const otp = generateOtp();

  // Delete old OTP records and create a fresh one
  await UserOtp.deleteMany({ user: userId });
  await UserOtp.create({
    user: userId,
    otp,
    pendingEmail: user.email,
    expiresAt: new Date(Date.now() + 1 * 60 * 1000)
  });

  await sendOtpEmail(user.email, otp);
  return otp;
};

export const resendPendingEmailOtp = async (userId) => {
  const user = await User.findById(userId);
  if (!user) return null;

  const existing = await UserOtp.findOne({ user: userId });
  const targetEmail = existing?.pendingEmail || user.pendingEmail;
  
  if (!targetEmail) return null; // safety net

  const otp = generateOtp();
  await UserOtp.deleteMany({ user: userId });
  await UserOtp.create({
    user: userId,
    otp,
    pendingEmail: targetEmail,
    expiresAt: new Date(Date.now() + 1 * 60 * 1000)
  });

  await sendOtpEmail(targetEmail, otp);
  return otp;
};

// ===== FORGOT PASSWORD =====
export const forgotPasswordOtp = async (email, name) => {
  const user = await User.findOne({ email });
  if (!user) return null;

  const otp = generateOtp();

  // 🔥 IMPORTANT: use same collection as verifyOtp
  await UserOtp.deleteMany({ user: user._id });

  await UserOtp.create({
    user: user._id,
    otp,
    pendingEmail: email,
    expiresAt: new Date(Date.now() + 3 * 60 * 1000)
  });

  await sendOtpEmail(email, otp, name);

  return user;
};

// ===== RESET PASSWORD =====
export const resetUserPassword = async (user, password) => {
  user.password = await bcrypt.hash(password, 10);
  await user.save();
  return user;
};

// ===== GOOGLE AUTH =====
export const handleGoogleAuth = async (user) => {
  if (user.isDeleted) {
    user.isDeleted = false;
    user.isBlocked = false;
    await user.save();
  }
  return user;
};
