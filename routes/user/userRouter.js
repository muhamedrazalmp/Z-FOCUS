import { ensureAuth } from '../../middlewares/auth.js';
import { upload } from "../../config/multer.js";
import express from 'express';
import * as homeController from '../../controllers/user/home/homeController.js';
import * as profileController from '../../controllers/user/profile/profileController.js';
import * as addressController from '../../controllers/user/address/addressController.js';
import * as shopController from '../../controllers/user/shop/shopController.js';
import * as productController from '../../controllers/user/product/productController.js';
import * as wishlistController from '../../controllers/user/wishlist/wishlistController.js';
import * as cartController from '../../controllers/user/cart/cartController.js';
import * as checkoutController from '../../controllers/user/checkout/checkoutController.js';
import * as walletController from '../../controllers/user/wallet/walletController.js';
import * as orderController from '../../controllers/user/order/orderController.js';
import * as contactController from '../../controllers/user/contact/contactController.js';
import * as referralController from '../../controllers/user/referral/referralController.js';
import * as reviewController from '../../controllers/user/review/reviewController.js';


const userRouter = express.Router();

userRouter.get('/', homeController.getHomePage);
userRouter.get('/collection',ensureAuth, homeController.getCollectionPage);


userRouter.get('/profile', profileController.getProfilePage);

userRouter.get('/edit', ensureAuth, profileController.getEditProfilePage);
userRouter.post('/edit', ensureAuth, upload.single('avatar'), profileController.updateProfile);

userRouter.get('/verify-profile-otp', profileController.getProfileVerificationPage);
userRouter.post("/verify-profile-otp", profileController.verifyProfileOtp);
userRouter.post("/resend-profile-otp", profileController.resentProfileOtp);


userRouter.get('/change', ensureAuth, profileController.getChangePasswordPage);
userRouter.post('/change', ensureAuth, profileController.updatePassword);

userRouter.get('/change-verify', ensureAuth, profileController.getPasswordVerificationPage);
userRouter.post('/change-verify', ensureAuth, profileController.verifyPasswordOtp);
userRouter.post('/resend-change-otp', ensureAuth, profileController.resendPasswordOtp);

userRouter.get('/address', ensureAuth, addressController.getAddressPage);

userRouter.get('/add-address', ensureAuth, addressController.getAddAddressPage);
userRouter.post('/add-address', ensureAuth, addressController.createAddress);

userRouter.post('/check-duplicate-address',ensureAuth,addressController.validateDuplicateAddress)

userRouter.get('/edit-address/:id', ensureAuth, addressController.getEditAddressPage);
userRouter.post('/edit-address/:id', ensureAuth, addressController.updateAddress);
userRouter.post('/delete-address/:id', ensureAuth, addressController.deleteAddress);

userRouter.get('/validate-pincode/:pincode', ensureAuth, addressController.validatePincode);


userRouter.get('/shop/filter', ensureAuth, shopController.getFilteredProducts);
userRouter.get('/shop', ensureAuth, shopController.getShopPage);


userRouter.get('/product/:id', ensureAuth, productController.getProductDetails);

userRouter.get("/wishlist", ensureAuth, wishlistController.getWishlistPage);
userRouter.post("/wishlist/toggle/:productId/:variantId", ensureAuth, wishlistController.toggleWishlistItem);
userRouter.post("/wishlist/clear", ensureAuth, wishlistController.clearWishlist);
userRouter.post("/wishlist/add-all-to-cart", ensureAuth, wishlistController.moveWishlistToCart);


userRouter.get('/cart', ensureAuth, cartController.getCartPage);
userRouter.post('/add-to-cart/:productId', ensureAuth, cartController.addCartItem);
userRouter.post('/remove-from-cart/:productId', ensureAuth, cartController.removeCartItem);
userRouter.post('/update-cart-qty', ensureAuth, cartController.updateCartItemQuantity);

userRouter.get("/navbar-counts", ensureAuth, cartController.getNavbarCounts);

userRouter.get('/checkout', ensureAuth, checkoutController.getCheckoutPage);
userRouter.post('/place-order', ensureAuth, checkoutController.createOrder);
userRouter.post('/save-checkout-session', ensureAuth, checkoutController.saveCheckoutSession);
userRouter.post('/apply-coupon', ensureAuth, checkoutController.applyCoupon);  

userRouter.post('/create-razorpay-order', ensureAuth, checkoutController.createRazorpayOrder);
userRouter.post('/verify-razorpay-payment', ensureAuth, checkoutController.verifyRazorpayPayment);
userRouter.post('/checkout/razorpay/initiate', ensureAuth, checkoutController.initiateRazorpayOrder);
userRouter.post('/razorpay/payment-failed', ensureAuth, checkoutController.markRazorpayPaymentFailed);
userRouter.post('/orders/:id/retry-payment', ensureAuth, checkoutController.retryRazorpayPayment);



userRouter.get('/wallet', ensureAuth, walletController.getWalletPage);
userRouter.get('/wallet/balance', ensureAuth, walletController.getWalletBalance);

userRouter.get('/order-success/:id', ensureAuth, orderController.getOrderSuccessPage);
userRouter.get('/order-failed{/:id}', ensureAuth, orderController.getOrderFailedPage);
userRouter.get('/orders', ensureAuth, orderController.getOrders);
userRouter.get('/orders/:id', ensureAuth, orderController.getOrderDetail);
 
userRouter.post('/orders/:id/items/:itemId/cancel', ensureAuth, orderController.cancelOrderItem);
userRouter.post('/orders/:id/cancel', ensureAuth, orderController.cancelOrder);
userRouter.post('/orders/:id/return', ensureAuth, orderController.returnOrder);
userRouter.get('/orders/:id/invoice', ensureAuth, orderController.downloadInvoice);

userRouter.get('/About',ensureAuth,contactController.getAboutPage)
userRouter.get('/contact',ensureAuth,contactController.getContactPage);
userRouter.post('/contact',contactController.createContactRequest);

userRouter.post('/api/referral/apply', ensureAuth, referralController.applyReferralCode);
userRouter.get('/api/referral/stats', ensureAuth, referralController.getReferralStats);


userRouter.get('/reviews', reviewController.getReviewsPage);
userRouter.post('/reviews', ensureAuth, reviewController.createReview);
userRouter.post('/reviews/:id/helpful', ensureAuth, reviewController.markReviewHelpful);

export default userRouter;