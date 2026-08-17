import bcrypt from 'bcrypt';
import User from "../../../models/userschema.js";
import Wallet from "../../../models/walletModel.js";
import UserOtp from "../../../models/UserOtp.js";

import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";
import { generateRefCode } from "../../../utils/referralCode.js";
import * as service from "../../../service/user/auth.service.js";

const getProfilePage = async (req, res) => {
  try {
    const userId = req.session.user?.id;

    if (!userId) {
      return res.redirect("/login");
    }

    const user = await User.findById(userId).select(
      "username email phone bio avatar referralCode referralBalance referredCount hasAppliedReferral isBlocked"
    );

    if (!user || user.isBlocked) {
      delete req.session.user;
      res.clearCookie("connect.sid");
      return res.redirect("/login");
    }

    if (!user.referralCode) {
      user.referralCode = await generateRefCode(user.username);
      await user.save();
    }

    const wallet = await Wallet.findOne({ user: userId });

    return res.status(STATUS_CODES.OK).render("user/home/profile", {
      user: {
        ...user.toObject(),
        referralCode: user.referralCode || "GENERATING...",
        referralBalance: user.referralBalance || 0,
        referredCount: user.referredCount || 0,
      },
      wallet: wallet || { balance: 0 },
      username: user.username || user.fullname,
      email: user.email,
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/profile",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD PROFILE",
    });
  }
};

const getEditProfilePage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?.id;

    if (!userId) {
      return res.redirect('/login');
    }

    const user = await User.findById(userId);

    if (!user) {
      return res.status(STATUS_CODES.NOT_FOUND).render("user/error/pageNotfound", {
        message: STATUS_MESSAGES.NOT_FOUND
      });
    }

    return res.status(STATUS_CODES.OK).render("user/home/edit", {
      user
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: null,
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD EDIT PROFILE"
    });
  }
};



const updateProfile = async (req, res) => {
  try {
    let userId = req.session.user?.id || req.user?.id;

    if (!userId) {
      return res.redirect("/login");
    }

    const { fullname, email, phone, bio } = req.body;

    const user = await User.findById(userId);

    if (!user) {
      return res.redirect("/profile");
    }

    let avatar = user.avatar;

    if (req.file) {
      avatar = req.file.filename;
    }

    const newEmail = email;
    const emailChanged = user.email !== newEmail;

    if (emailChanged && user.googleId) {
      req.flash("error", "Google users change their email address");
      return res.redirect("/edit");
    }

    if (emailChanged) {
      const existingUser = await User.findOne({ email: newEmail });

      if (existingUser && existingUser._id.toString() !== userId) {
        req.flash("error", "Email already in use");
        return res.redirect("/edit");
      }

      await User.findByIdAndUpdate(userId, {
        pendingEmail: newEmail,
        username: fullname,
        phone,
        bio,
        avatar,
      });

      req.session.userId = user._id;

      await service.createOtp(user._id, newEmail);

      req.flash(
        "success",
        `OTP sent to ${email}. Please verify to update your profile.`
      );

      return res.redirect("/verify-profile-otp");
    }

    if (phone) {
      const phoneRegex = /^(?:\+91|0)?[6-9]\d{9}$/;

      if (!phoneRegex.test(phone)) {
        req.flash("error", "Please enter a valid phone number");
        return res.redirect("/edit");
      }
    }

    user.username = fullname;
    user.email = email;
    user.phone = phone;
    user.bio = bio;
    user.avatar = avatar;

    await user.save();

    req.flash("success", "Profile updated successfully");

    return res.redirect("/profile");
  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/edit",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO UPDATE PROFILE",
    });
  }
};



const getProfileVerificationPage = async (req, res) => {
  try {
    const userId = req.session.userId;
    const user = userId ? await User.findById(userId) : null;
    const otpRecord = userId ? await UserOtp.findOne({ user: userId }) : null;


    return res.status(STATUS_CODES.OK).render('user/home/email-verify', {
      pendingEmail: user?.pendingEmail || null,
      otpExpiresAt: otpRecord?.expiresAt || null   // 👈 new
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: null,
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD VERIFY PAGE"
    });
  }
};

const verifyProfileOtp = async (req, res) => {
  try {
    const { otp } = req.body;
    const userId = req.session.userId || req.session.user?.id || req.user?._id;

    if (!userId) {
      req.flash('error', 'Session expired. Please login again.');
      return res.redirect('/login');
    }

    const result = await service.verifyUserOtp(userId, otp);

    if (!result.success) {
      req.flash('error', result.message || 'Invalid or expired OTP');
      return res.redirect('/verify-profile-otp');   // ✅ fixed — was '/email-verify'
    }

    await User.findByIdAndUpdate(userId, {
      email: result.record.pendingEmail,
      $unset: { pendingEmail: "" },
      isEmailVerified: true
    });

    delete req.session.user;
    delete req.session.userId;

    req.flash('success', 'Email verified successfully! Please login.');
    return res.redirect('/login');

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/verify-profile-otp",   // ✅ also fix this — was '/email-verify'
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO VERIFY OTP"
    });
  }
};

const resentProfileOtp = async (req, res) => {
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

    const result = await service.resendPendingEmailOtp(userId);

    if (!result) {
      req.flash('error', 'Failed to resend OTP. Please try again.');
      return res.redirect('/verify-profile-otp');
    }

    req.flash('success', 'OTP resent successfully');
    return res.redirect('/verify-profile-otp');

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/verify-profile-otp",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO RESEND OTP"
    });
  }
};



const getChangePasswordPage = async (req, res) => {
  try {
    return res.status(STATUS_CODES.OK).render('user/home/reset');
  } catch (error) {
    return handleError(res, error, {
      redirectPath: null,
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD CHANGE PASSWORD PAGE"
    });
  }
};

const updatePassword = async (req, res) => {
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
    if (!user) {
      req.flash('error', 'User not found. Please login again.');
      return res.redirect('/login');
    }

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
    req.session.pendingPassword = hashedPassword;
    req.session.passwordUserId = userId;

    await service.createOtp(userId, user.email);

    req.flash('success', `OTP sent to ${user.email}. Please verify to confirm password change.`);
    return res.redirect('/change-verify');

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/change",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO CHANGE PASSWORD"
    });
  }
};



const getPasswordVerificationPage = async (req, res) => {
  try {
    if (!req.session.pendingPassword || !req.session.passwordUserId) {
      return res.redirect("/change");
    }

    const otpRecord = await UserOtp.findOne({
      user: req.session.passwordUserId,
      used: false
    });

    if (!otpRecord) {
      req.flash("error", "OTP not found. Please request a new one.");
      return res.redirect("/change");
    }

    const user = await User.findById(req.session.passwordUserId);

    return res.status(STATUS_CODES.OK).render("user/home/forgot-verify", {
      expiresAt: otpRecord.expiresAt.getTime(),
      userEmail: user?.email || null   
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/change",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD VERIFY PAGE"
    });
  }
};

const verifyPasswordOtp = async (req, res) => {
  try {
    const { otp } = req.body;
    const userId = req.session.passwordUserId;
    const pendingPassword = req.session.pendingPassword;

    if (!userId || !pendingPassword) {
      req.flash("error", "Session expired. Please try again.");
      return res.redirect("/change");
    }

    const result = await service.verifyUserOtp(userId, otp);

    if (!result.success) {
      req.flash("error", result.message || "Invalid or expired OTP");
      return res.redirect("/change-verify");
    }

    await User.findByIdAndUpdate(userId, {
      password: pendingPassword,
    });

    delete req.session.pendingPassword;
    delete req.session.passwordUserId;

    req.flash("success", "Password changed successfully. Please login again.");

    req.session.save((saveErr) => {
      if (saveErr) {
        return handleError(res, saveErr, {
          redirectPath: "/change-verify",
          statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
          message: "FAILED TO SAVE SESSION",
        });
      }

      req.logout?.((logoutErr) => {
        if (logoutErr) {
          return handleError(res, logoutErr, {
            redirectPath: "/change-verify",
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "FAILED TO LOGOUT USER",
          });
        }

        req.session.destroy((err) => {
          if (err) {
            return handleError(res, err, {
              redirectPath: "/change-verify",
              statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
              message: "FAILED TO DESTROY SESSION"
            });
          }

          res.clearCookie("zfocus.sid");


          req.session = null;

          req.sessionStore.generate(req);

          req.flash(
            "success",
            "Password changed successfully. Please login again."
          );

          req.session.save((saveErr) => {
            if (saveErr) {
              return handleError(res, saveErr, {
                redirectPath: "/login",
                statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
                message: "FAILED TO CREATE NEW SESSION"
              });
            }

            return res.redirect("/login");
          });
        });
      });
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/change-verify",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO VERIFY OTP",
    });
  }
};



const resendPasswordOtp = async (req, res) => {
  try {
    const userId = req.session.passwordUserId;
    if (!userId) {
      req.flash('error', 'Session expired. Please try again.');
      return res.redirect('/change');
    }

    const user = await User.findById(userId);
    if (!user) {
      req.flash('error', 'User not found. Please login again.');
      return res.redirect('/login');
    }

    await service.createOtp(userId, user.email);

    req.flash('success', 'OTP resent successfully');
    return res.redirect('/change-verify');

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/change-verify",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO RESEND OTP"
    });
  }
};

export {
  getProfilePage, getEditProfilePage, updateProfile,
  getProfileVerificationPage, verifyProfileOtp, resentProfileOtp,
  getChangePasswordPage, updatePassword, getPasswordVerificationPage,
  verifyPasswordOtp, resendPasswordOtp
};