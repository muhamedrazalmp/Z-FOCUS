import walletModel from "../models/walletModel";
export const creditWallet = async (userId, amount, description) => {
  try {
    console.log('creditWallet called:', { userId, amount, description }); // ADD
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
    console.log('wallet saved:', wallet.balance); // ADD
    return wallet;
  } catch (error) {
    console.error('creditWallet ERROR:', error); // ADD
  }
};