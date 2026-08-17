import User from "../../models/userschema.js";
import handleError from "../../utils/handleError.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../utils/statusCodes.js";
import Order from "../../models/Order.js";

export const getCustomers = async (req,res) => {
    try{

        const page = parseInt(req.query.page) || 1;
        const limit = 5;
        const skip = (page -1) * limit;

        const totalCustomers = await User.countDocuments({role: "user" });

        const customers = await User.find({ role: "user" })
            .sort({createdAt: -1})
            .skip(skip)
            .limit(limit)
            .lean();

        const orderData = await Order.aggregate([
            {$match:{user:{$in: customers.map(c=> c._id)}}},
            {$group:{_id:"$user", orderCount: {$sum:1} , totalSpend: {$sum: "$totalAmount"}}}
        ])

        const orderMap = {};
        orderData.forEach(od => {
            orderMap[od._id.toString()] = {
                orderCount: od.orderCount,
                totalSpend: od.totalSpend
            };
        });

        const formattedCustomers = customers.map(user => {
            const data = orderMap[ user._id.toString()] || {};

            return {
                _id: user._id,
                name: user.fullname || user.username,
                email: user.email,
                isBlocked: user.isBlocked,
                orderCount: data.orderCount || 0,
                totalSpend: data.totalSpend || 0,
                createdAt: user.createdAt
            };
        });

        const totalPages = Math.ceil(totalCustomers / limit);

        res.render('admin/customers', {
            customers: formattedCustomers,
            currentPage: page,
            totalPages,
            currentRoute: "/admin/customers"
        });


    }catch(error){
        handleError(res,error,{
            redirectPath: "/admin/dashboard",
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "FAILED TO LOAD CUSTOMERS"
        });
    }
}

export const getEditCustomers = async (req,res) => {
    try{

        const {id} = req.params;

        const customers = await User.findById(id).lean();

        if(!customers){
            req.flash("Not found customers ",error)
        }

        res.render("admin/edit-customers",{
            customers
        });

    }catch(error){

        handleError(res, error, {
            redirectPath: "/admin/customers",
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "FAILED TO LOAD CUSTOMER DETAILS"
        });

    }
}

export const updateCustomers = async (req,res) => {
    try{

        const {id} = req.params;
        const {fullname , email} = req.body;

        await User.findByIdAndUpdate(id,{
            fullname,
            email
        });

        res.redirect('/admin/customers');

    }catch(error){

        handleError(res, error, {
            redirectPath: "/admin/customers",
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "FAILED TO UPDATE CUSTOMER"
        });

    }
}

export const toogleCustomerStatus = async (req, res) => {
    try {
        const { id } = req.params;

        const user = await User.findById(id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        user.isBlocked = !user.isBlocked;

        await user.save();

        return res.status(200).json({
            success: true,
            message: "Updated successfully",
            isBlocked: user.isBlocked,
            user
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

export const deleteCustomer = async (req,res)=> {
    try{

        const {id} = req.params;

        const user = await User.findById(id);

        if(!user){
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: STATUS_MESSAGES.NOT_FOUND,
            });
        }

        await User.findByIdAndDelete(id);

        return res.status(STATUS_CODES.OK).json({
            success: true,
            message: STATUS_MESSAGES.DELETED,
        })

    }catch(error){
        
        return res.status(STATUS_CODES.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: STATUS_MESSAGES.INTERNAL_ERROR,
            error: error.message,
        })

    }
}

