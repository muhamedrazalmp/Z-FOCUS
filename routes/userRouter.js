import { ensureAuth } from '../middlewares/auth.js';
import { addAddress, changePassword, deleteAddress, editAddress, editProfile, getEditProfile, getProfilePage, loadAddaddress, loadAddress, loadchangePassword, loadEditAddress, loadVerify, validatePincode, verifyProfileEmail } from  '../controllers/user/userController.js'
import { upload } from "../config/multer.js";
import router from './authRouter.js';

router.get('/profile',getProfilePage);

router.get('/edit',ensureAuth,getEditProfile);
router.post('/edit', ensureAuth, upload.single('avatar'), editProfile);
router.get('/verify-profile-otp',loadVerify);
router.post("/verify-profile-otp", verifyProfileEmail);

router.get('/change',ensureAuth,loadchangePassword);
router.post('/change',ensureAuth,changePassword);

router.get('/address',ensureAuth,loadAddress)

router.get('/add-address',ensureAuth,loadAddaddress);
router.post('/add-address',ensureAuth,addAddress);

router.get('/edit-address/:id',ensureAuth,loadEditAddress);
router.post('/edit-address/:id',ensureAuth,editAddress)
router.post('/delete-address/:id', ensureAuth, deleteAddress);


router.get('/validate-pincode/:pincode', ensureAuth, validatePincode);




export default router