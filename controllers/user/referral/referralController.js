import User from "../../../models/userschema.js"
import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";
import { creditWallet } from "../../../utils/walletUtil.js";

export const applyReferralCode = async (req, res) => {
  try {
    
    const { referralCode } = req.body;

    const userId = req.session.user?.id || req.user?._id;

    const currentUser = await User.findById(userId);

    if (!currentUser) {
        return res.status(STATUS_CODES.NOT_FOUND).json({
            success: false,
            message: STATUS_MESSAGES.USER_NOT_FOUND
        });
    }

    if (currentUser.hasAppliedReferral) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "You have already applied a referral code"
      });
    }

    if (
      currentUser.referralCode ===
      referralCode.toUpperCase()
    ) {
      return res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "You cannot use your own referral code"
      });
    }

    const referrer = await User.findOne({
      referralCode: referralCode.toUpperCase()
    });

    if (!referrer) {
      return res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Invalid referral code"
      });
    }

    currentUser.referredBy = referrer._id;
    currentUser.hasAppliedReferral = true;

    await currentUser.save();

    await creditWallet(
      currentUser._id,
      200,
      "Welcome bonus - referral code applied"
    );

    await creditWallet(
      referrer._id,
      500,
      `Referral bonus - ${currentUser.username} joined using your code`
    );

    referrer.referredCount += 1;

    await referrer.save();

    return res.status(STATUS_CODES.OK).json({
      success: true,
      message:
        "Referral code applied successfully! ₹200 added to your wallet."
    });

  } catch (error) {
    handleError(res, error);

    return res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json({
        success: false,
        message: STATUS_MESSAGES.INTERNAL_ERROR
      });
  }
};

export const getReferralStats = async (req, res) => {
  try {
    const user = await User.findById(
      req.user._id
    ).select(
      "referralCode referralBalance referredCount"
    );

    return res.status(STATUS_CODES.OK).json({
      success: true,
      data: user
    });

  } catch (error) {
    handleError(res, error);

    return res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json({
        success: false,
        message: STATUS_MESSAGES.INTERNAL_ERROR
      });
  }
};