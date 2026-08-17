import { getOrCreateWallet } from "../../../service/user/wallet.service.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";


const getWalletPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const wallet = await getOrCreateWallet(userId);

    const transactions = wallet.transactions
      ? [...wallet.transactions].reverse()
      : [];

    return res.status(STATUS_CODES.OK).render('user/home/wallet', {
      wallet,
      transactions
    });
  } catch (error) {
    console.error('getWalletPage error:', error);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).render('user/error/pageNotfound', {
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

const getWalletBalance = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    const wallet = await getOrCreateWallet(userId);

    return res.status(STATUS_CODES.OK).json({
      success: true,
      balance: wallet.balance
    });
  } catch (error) {
    console.error('getWalletBalance error:', error);
    return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};

export { getWalletPage, getWalletBalance };