import { ensureAuth } from '../middlewares/auth.js';
import * as userController from '../controllers/user/userController.js';
import { upload } from "../config/multer.js";
import express from 'express';

const userRouter = express.Router();

userRouter.get('/', userController.getHomePage);

userRouter.get('/collection',ensureAuth, userController.loadCollection);

userRouter.get('/profile', userController.getProfilePage);

userRouter.get('/edit', ensureAuth, userController.getEditProfile);
userRouter.post('/edit', ensureAuth, upload.single('avatar'), userController.editProfile);
userRouter.get('/verify-profile-otp', userController.loadVerify);
userRouter.post("/verify-profile-otp", userController.verifyProfileEmail);
userRouter.post("/resend-profile-otp", userController.resentOtp);

userRouter.get('/change', ensureAuth, userController.loadchangePassword);
userRouter.post('/change', ensureAuth, userController.changePassword);
userRouter.get('/change-verify', ensureAuth, userController.loadChangeVerify);
userRouter.post('/change-verify', ensureAuth, userController.verifyChangePassword);
userRouter.post('/resend-change-otp', ensureAuth, userController.resendChangeOtp);

userRouter.get('/address', ensureAuth, userController.loadAddress)

userRouter.get('/add-address', ensureAuth, userController.loadAddaddress);
userRouter.post('/add-address', ensureAuth, userController.addAddress);

userRouter.get('/edit-address/:id', ensureAuth, userController.loadEditAddress);
userRouter.post('/edit-address/:id', ensureAuth, userController.editAddress)
userRouter.post('/delete-address/:id', ensureAuth, userController.deleteAddress);

userRouter.get('/validate-pincode/:pincode', ensureAuth, userController.validatePincode);

// SHOP ROUTES
userRouter.get('/shop/filter', ensureAuth, userController.filterShopProducts)
userRouter.get('/shop', ensureAuth, userController.loadShopPage);

// PRODUCT ROUTES
userRouter.get('/product/:id', ensureAuth, userController.loadProductDetails);

//WISHLIST
userRouter.get("/wishlist", ensureAuth, userController.getWishlistPage);
userRouter.post("/wishlist/toggle/:productId", ensureAuth, userController.toggleWishlist);
userRouter.post("/wishlist/clear", ensureAuth, userController.clearWishlist);
userRouter.post("/wishlist/add-all-to-cart", ensureAuth, userController.addAllToCart);


// CART ROUTES
userRouter.get('/cart', ensureAuth, userController.getCartPage);
userRouter.post('/add-to-cart/:productId', ensureAuth, userController.addToCart);
userRouter.post('/remove-from-cart/:productId', ensureAuth, userController.removeCart)
userRouter.post('/update-cart-qty', ensureAuth, userController.updateCartQuantity);

userRouter.get("/navbar-counts", ensureAuth, userController.getNavbarCounts);

// CHECKOUT ROUTES
userRouter.get('/checkout', ensureAuth, userController.loadcheckout);
userRouter.post('/place-order', ensureAuth, userController.placeOrder);
userRouter.post('/save-checkout-session', ensureAuth, userController.saveCheckoutSession);
userRouter.post('/apply-coupon', ensureAuth, userController.applyCoupon);  

userRouter.post('/create-razorpay-order', userController.createRazorpayOrder);
userRouter.post('/verify-razorpay-payment', userController.verifyRazorpayPayment);

//WALLET ROUTES
userRouter.get('/wallet', ensureAuth, userController.getWalletPage);
userRouter.get('/wallet/balance', ensureAuth, userController.getWalletBalance);

// ORDER ROUTES
userRouter.get('/order-success/:id', ensureAuth, userController.orderSuccess);
userRouter.get('/order-failed', ensureAuth, userController.orderFailed);   
userRouter.get('/orders', ensureAuth, userController.getOrders);
userRouter.get('/orders/:id', ensureAuth, userController.getOrderDetail);
 
userRouter.post('/orders/:id/cancel', ensureAuth, userController.cancelOrder);
userRouter.post('/orders/:id/return', ensureAuth, userController.returnOrder);
userRouter.get('/orders/:id/invoice', ensureAuth, userController.downloadInvoice);

userRouter.get('/About',ensureAuth,userController.aboutPage)
userRouter.get('/contact',ensureAuth,userController.ContactPage);

// Referral routes
userRouter.post('/api/referral/apply', ensureAuth, userController.applyReferralCode);
userRouter.get('/api/referral/stats', ensureAuth, userController.getReferralStats);


userRouter.get('/reviews', userController.getReviewsPage);
userRouter.post('/reviews', ensureAuth, userController.submitReview);
userRouter.post('/reviews/:id/helpful', ensureAuth, userController.markHelpful);

export default userRouter;