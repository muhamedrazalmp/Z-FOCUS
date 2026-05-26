import mongoose from 'mongoose';
const Schema = mongoose.Schema;

const userSchema = new Schema({
    username: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String },
    role: { type: String, default: 'user' },
    isEmailVerified: { type: Boolean, default: false },
    isBlocked: { type: Boolean, default: false },
    googleId: { type: String, sparse: true },
    referralCode: { type: String, unique: true, sparse: true },
    referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    referralBalance: { type: Number, default: 0 },
    referredCount: { type: Number, default: 0 },
    hasAppliedReferral: { type: Boolean, default: false } // Prevent double referral
}, { timestamps: true });

const User = mongoose.model('User', userSchema);
export default User;
