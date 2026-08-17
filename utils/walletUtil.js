import Wallet from "../models/walletModel.js";
export const creditWallet = async (userId, amount, description) => {
  try {
    console.log('creditWallet called:', { userId, amount, description }); 
    let wallet = await Wallet.findOne({ user: userId });
    if (!wallet) wallet = new Wallet({ user: userId, balance: 0, transactions: [] });

    wallet.balance += amount;
    wallet.transactions.push({
      type: 'credit',
      amount,
      description,
      balanceAfter: wallet.balance
    });

    await wallet.save();
    console.log('wallet saved:', wallet.balance); 
    return wallet;
  } catch (error) {
    console.error('creditWallet ERROR:', error); 
  }
};