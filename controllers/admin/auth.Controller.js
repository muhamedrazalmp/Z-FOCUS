import User from "../../models/userschema.js";
import handleError from "../../utils/handleError.js";
import {STATUS_CODES} from "../../utils/statusCodes.js";
import bcrypt from "bcrypt";

export const renderLoginPage = async (req,res)=>{
    try{   
        res.render('admin/login',{
        message: null
    });
    }catch(error){
        res.render('user/error/pageNotFound');
    }
}

export const login = async (req,res)=>{
    try{

        const { email , password } = req.body;

         if(
             email === process.env.ADMIN_EMAIL &&
             password === process.env.ADMIN_PASSWORD
         ){
            req.session.admin = {
                email: process.env.ADMIN_EMAIL,
                role: "admin",
            }

            return res.redirect('/admin/dashboard');
         }

         const user = await User.findOne({ email });

         if (!user) {
            req.flash("error", "Invalid email or password");
            console.log("User not found");
            return res.redirect("/user/login");
         }

         const isMatch = await bcrypt.compare(password , user.password);

         if(!isMatch){
            req.session.user = null;
            req.session.isUser = false;

            req.flash("error", "Invalid email or password");
            return res.redirect("/login");
         }

         req.session.user = user._id;
         req.session.isUser = true;

         return res.redirect('/dashboard');
         
    }catch(error){
        handleError(req, res, error, {
            redirectPath: "/admin/login",
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "LOGIN FAILED. PLEASE TRY AGAIN"
        });
    }
}

export const logout = async (req,res)=>{
    try{
        delete req.session.admin;

        await new Promise((resolve,reject)=>{
            req.session.destroy((err)=>{
                if(err) return reject(err);
                resolve();
            })
        })

        res.clearCookie("admin.sid");
        return res.redirect("/admin");

    }catch(error){
        handleError(req, res, error, {
            redirectPath: "/admin/dashboard",
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "Logout failed"
        });
    }
};