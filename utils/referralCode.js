import  User from '../models/userschema.js';

export async function generateRefCode(name){

    const prefix = name.substring(0,3).toUpperCase();
    const random = Math.random().toString(36).substring(2,6).toUpperCase();
    const code = prefix + random;
    const exists = await User.findOne({ referralCode : code});
    if(exists){
        return generateRefCode(name);
    }
    return code;
}

export async function generateMissingReferralCodes() {
    const users = await User.find({ referralCode: { $exists: false } });
    for (const user of users) {
        const code = await generateRefCode(user.username);
        user.referralCode = code;
        await user.save();
        console.log(`Generated code ${code} for ${user.username}`);
    }
}