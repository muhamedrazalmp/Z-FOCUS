import mongoose from 'mongoose';

 const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String },
    role: { type: String, default: 'user' },
    isEmailVerified: { type: Boolean, default: false },
    googleId: { type: String, sparse: true , unique:true},
    isBlocked:{type:Boolean , default:false},
    
    fullname: { type: String }, 
    phone: { type: String },     
    bio: { type: String },       
    avatar: { type: String }, 
  },
  { timestamps: true }
);

const User = mongoose.model('User', userSchema);
export default User;

 const userOtpSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',      // Link to User schema
    required: true,
  },

  otp: {
    type: String,
    
  },
  pendingEmail: { type: String },

  expiresAt: {
    type: Date,
    required: true,
    default: () => Date.now() + 1 * 60 * 1000 // 1 minutes from creation
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  used: {
    type: Boolean,
    default: false
  }
});


userOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const UserOtp =  mongoose.model('UserOtp', userOtpSchema); 


