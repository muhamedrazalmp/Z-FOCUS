import mongoose from "mongoose";

const contactSchema = new mongoose.Schema({
    name: String,
    email: String,
    phone: String,
    subject: String,
    message: String,
    status:{
        type: String,
        default: "pending"
    }
},{timestamps: true

});

export default mongoose.model("contact", contactSchema)