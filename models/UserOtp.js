import mongoose from 'mongoose';
const Schema = mongoose.Schema;

const userOtpSchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    otp: { type: String, required: true },
    pendingEmail: { type: String },
    used: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true }
}, { timestamps: true });

const UserOtp = mongoose.model('UserOtp', userOtpSchema);
export default UserOtp;
