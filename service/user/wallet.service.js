
import Wallet from "../../models/walletModel.js";

export const getOrCreateWallet = async (userId) => {
  let wallet = await Wallet.findOne({
    user: userId
  });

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