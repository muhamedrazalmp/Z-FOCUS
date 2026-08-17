import Order from "../../models/Order.js"
import products from "../../models/products.js";
import handleError from "../../utils/handleError.js";
import Wallet from "../../models/walletModel.js";
import Refund from "../../models/refundModel.js";
import  { STATUS_CODES } from "../../utils/statusCodes.js";

export const getOrders = async (req, res) => {
    try {

        const page = parseInt(req.query.page) || 1;
        const limit = 4;
        const skip = (page - 1) * limit;

        const orders = await Order.find()
            .populate("user", "name email username")
            .populate("items.product", "name price images")
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);

        const totalOrders = await Order.countDocuments();

        const allOrders = await Order.find().select("status totalAmount").lean();

        const stats = {
            pending: allOrders.filter(o => o.status === STATUS_CODES.ORDER_PENDING).length,
            processing: allOrders.filter(o => o.status === STATUS_CODES.ORDER_PROCESSING).length,
            shipped: allOrders.filter(o => o.status === STATUS_CODES.ORDER_SHIPPED).length,
            delivered: allOrders.filter(o => o.status === STATUS_CODES.ORDER_DELIVERED).length,
            cancelled: allOrders.filter(o => o.status === STATUS_CODES.ORDER_CANCELLED).length,
            totalRevenue: allOrders
                .filter(o => o.status === STATUS_CODES.ORDER_DELIVERED)
                .reduce((sum, o) => sum + o.totalAmount, 0)
        };

        const formattedOrders = orders.map(order => ({
            ...order.toObject(),
            userDetails: order.user
        }));

        const totalPages = Math.ceil(totalOrders / limit);

        res.render('admin/orders', {
            orders: formattedOrders,
            stats,
            currentRoute: '/admin/orders',
            totalPages,
            currentPage: page
        });

    } catch (error) {
        handleError(res, error, "/admin/dashboard", {
            statusCodes: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: 'SHOW ORDERS FAILED'
        });
    }
};

export const getOrderById = async (req,res) => {
    try{
        const order = await Order.findById(req.params.id)
            .populate('user','name email phone address username')
            .populate('items.product', 'name price images description sku')  
            .populate('address');

        if(!order){
            return res.redirect("/admin/orders");
        }

        const orderSummary = {
            subtotal: order.items.reduce((sum, item) => sum + (item.price * item.quantity), 0),  
            tax: order.tax || 0,
            shipping: order.shippingCost || 0,
            total: order.totalAmount,
            itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0)  
        };

        res.render('admin/orderDetails',{
            order: order.toObject(),
            orderSummary: orderSummary,  
            currentRoute: '/admin/orders'
        });

    }catch(error){
        console.error(error);
        res.redirect('/admin/orders');
    }
};

export const printOrder = async (req,res) => {
    try{

        const order = await Order.findById(req.params.id)
            .populate(
                'user',
                'name email phone address username'
            )
            .populate(
                'items.product',
                'name price'
            );

        if(!order){
            return res.redirect('/admin/orders');
        }

        return res.render(
            'admin/printOrder',
            {
                order: order.toObject()
            }
        );

    }catch(error){

        console.error(error);

        return res.redirect(
            '/admin/orders'
        );

    }
};

export const updateOrderStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const order = await Order.findById(id);

        if (!order) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: "ORDER iS NOT FOUND"
            });
        }

        if (order.status === STATUS_CODES.ORDER_CANCELLED) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: "Cannot update cancelled order"
            });
        }

        const oldStatus = order.status;
        order.status = status;

        if (status === STATUS_CODES.ORDER_DELIVERED) {
            order.deliveredAt = new Date();
        }

         const ITEM_STAGE_ORDER = [
             'Active',
             STATUS_CODES.ORDER_PROCESSING,
             STATUS_CODES.ORDER_SHIPPED,
             STATUS_CODES.ORDER_DELIVERED
         ];

        const terminal = [
            STATUS_CODES.ORDER_CANCELLED,
            STATUS_CODES.ORDER_RETURNED,
            STATUS_CODES.ORDER_RETURN_REQUESTED
        ];

        if (status === STATUS_CODES.ORDER_CANCELLED && oldStatus !== STATUS_CODES.ORDER_CANCELLED) {
           
            for (const item of order.items) {
                if (item.status === STATUS_CODES.ORDER_CANCELLED || item.status === STATUS_CODES.ORDER_DELIVERED) continue;

                item.status = STATUS_CODES.ORDER_CANCELLED;

                await products.updateOne(
                    { _id: item.product, "variants._id": item.variantId },
                    { $inc: { "variants.$.stock": item.quantity } }
                );
            }
        } else if ([STATUS_CODES.ORDER_PROCESSING, STATUS_CODES.ORDER_SHIPPED, STATUS_CODES.ORDER_DELIVERED].includes(status)) {
            const targetIndex = ITEM_STAGE_ORDER.indexOf(status);
            order.items.forEach(item => {
                if (terminal.includes(item.status)) return;          
                 const currentIndex = ITEM_STAGE_ORDER.indexOf(item.status);
                 if (currentIndex !== -1 && currentIndex >= targetIndex) return;  
                 item.status = status;
            });
        }

        await order.save();

        res.status(STATUS_CODES.OK).json({
            success: true,
            message: "ORDER STATUS UPDATED SUCCESSFULLY"
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: 'UPDATE ORDER STATUS FAILED'
        });
    }
};

export const cancelOrder = async (req, res) => {
    try {
        const { id } = req.params;
        const order = await Order.findById(id);

        if (!order) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: "Order not found"
            });
        }

        if (![STATUS_CODES.ORDER_PENDING, STATUS_CODES.ORDER_PROCESSING].includes(order.status)) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: `Cannot cancel order with status: ${order.status}. Only Pending or Processing orders can be cancelled.`
            });
        }

        order.status = STATUS_CODES.ORDER_CANCELLED;

        const cancelledItems = []

        for (const item of order.items) {
            if (item.status === STATUS_CODES.ORDER_CANCELLED || item.status === STATUS_CODES.ORDER_DELIVERED) continue;
            item.status = STATUS_CODES.ORDER_CANCELLED;
            cancelledItems.push(item);

            await products.updateOne(
                { _id: item.product, "variants._id": item.variantId },
                { $inc: { "variants.$.stock": item.quantity } }
            );
        }

        await refundCancelledItems(order, cancelledItems);

        await order.save();

        res.status(STATUS_CODES.OK).json({
            success: true,
            message: 'Order cancelled successfully'
        });

    } catch (error) {
        handleError(res, error, {
            statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
            message: "CANCEL ORDER FAILED"
        });
    }
};

export const updateOrderItemStatus = async (req,res) => {
    try{

        const {orderId , itemId } = req.params;
        const {status} = req.body;

        const validStatuses = [
            STATUS_CODES.PRODUCT_ACTIVE,
            STATUS_CODES.ORDER_PROCESSING,
            STATUS_CODES.ORDER_SHIPPED,
            STATUS_CODES.ORDER_DELIVERED,
            STATUS_CODES.ORDER_CANCELLED,
            STATUS_CODES.ORDER_RETURN_REQUESTED,
            STATUS_CODES.ORDER_RETURNED
        ];

        if(!validStatuses.includes(status)){
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: 'Invalid status'
            });
        }

        const order = await Order.findById(orderId);

        if(!order){
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: 'Order not found'
            });
        }

        const itemIndex = order.items.findIndex(
            item => item._id.toString() === itemId
        );

        if(itemIndex === -1){
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success:false,
                message:'Item not found in order'
            });
        }

        const item = order.items[itemIndex];
        const oldStatus = item.status;

        if(oldStatus === status){
            return res.status(STATUS_CODES.OK).json({
                success:true,
                message:'Status already updated'
            });
        }

        item.status = status;

        if(
            status === STATUS_CODES.ORDER_CANCELLED &&
            oldStatus !== STATUS_CODES.ORDER_CANCELLED
        ){
            await products.updateOne(
                {
                    _id:item.product,
                    "variants._id": item.variantId
                },
                {
                    $inc:{
                        "variants.$.stock": item.quantity
                    }
                }
            );
        }


        if(
            status === STATUS_CODES.ORDER_RETURNED &&
            oldStatus !== STATUS_CODES.ORDER_RETURNED
        ){
            await products.updateOne(
                {
                    _id:item.product,
                    "variants._id": item.variantId
                },
                {
                    $inc:{
                        "variants.$.stock": item.quantity
                    }
                }
            );
        }

        recalculateOrderStatus(order);

        await order.save();

        const populateOrder = 
            await Order.findById(orderId)
                .populate(
                    'user',
                    'username email phone'
                )
                .populate('address');

        return res.status(STATUS_CODES.OK).json({
            success: true,
            message: `Item status to ${status}`,
            order: populateOrder
        })


    }catch(error){
         handleError(res, error, {

            statusCode:
                STATUS_CODES.INTERNAL_SERVER_ERROR,

            message:
                'UPDATE ITEM STATUS FAILED'

        });
    }
}

export const cancelOrderItem = async (req,res) => {
    try{

        const {orderId , itemId} = req.params;
        const {reason} = req.body;

        const order  = await Order.findById(orderId);

        if(!order){
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: 'Order not found'
            });
        }

        const itemIndex = order.items.findIndex(
            item => item._id.toString() === itemId
        );

        if(itemIndex === -1) {
            return res.status(STATUS_CODES.NOT_FOUND).json({
                success: false,
                message: 'Item not found in order'
            });
        }

        const item = order.items[itemIndex];

        if(item.status === STATUS_CODES.ORDER_CANCELLED){
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: 'Item is already cancelled'
            });
        }

        if (item.status === STATUS_CODES.ORDER_DELIVERED) {
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: 'Cannot cancel delivered item'
            });
        }

        item.status = STATUS_CODES.ORDER_CANCELLED;
        item.cancellationReason =
            reason || 'Cancelled by Admin';

            await products.updateOne(
                { _id: item.product, "variants._id": item.variantId },
                { $inc: { "variants.$.stock": item.quantity } }
            )

            await refundCancelledItems(order, [item]);

            recalculateOrderStatus(order);
            if(order.status === STATUS_CODES.ORDER_CANCELLED){
                order.cancellationReason = 'All items cancelled';
            }
        
        await order.save();

        const populateOrder = await Order.findById(orderId)
            .populate('user','username email phone')
            .populate('address');

        res.status(STATUS_CODES.OK).json({
            success: true,
            message: 'Item cancelled successfully',
            order: populateOrder
        });

    }catch(error){
        handleError(res, error, {
            statusCode:
                STATUS_CODES.INTERNAL_SERVER_ERROR,
            message:
                'CANCEL ITEM FAILED'
        });
    }
};

export const bulkUpdateStatus = async (req,res) => {
    try{

        const {orderIds , status} = req.body;

        if(!orderIds || !orderIds.length){
            return res.status(STATUS_CODES.BAD_REQUEST).json({
                success: false,
                message: 'No orders selected'
            })
        }

        const result = await Order.updateMany(
            {
                _id: {
                    $in: orderIds
                },
                status: {
                    $ne: 'Cancelled'
                }
            },
            {
                $set: {
                    status,
                    
                    ...(status === "Delivered" ? { deliveredAt: new Date()} : {})
                }
            }
        );

        res.status(STATUS_CODES.OK).json({
            success: true,
            message:  `${result.modifiedCount} orders updated successfully`,
            modifiedCount: result.modifiedCount
        })

    }catch(error){
        handleError(res, error, {

            statusCode:
                STATUS_CODES.INTERNAL_SERVER_ERROR,

            message:
                'BULK UPDATE STATUS FAILED'

        });
    }
};

export const exportOrdersCSV = async (req, res) => {
  try {
    const orders = await Order.find()
      .populate('user', 'name email username');

    let csv =
      'Order ID,Customer Name,Username,Email,Total Amount,Status,Order Date,Items Count\n';

    orders.forEach(o => {
      const itemCount = o.items.reduce(
        (sum, item) => sum + item.quantity,
        0
      );

      csv += `"${o.orderId}","${o.user?.name || 'Guest'}","${o.user?.username || 'N/A'}","${o.user?.email || 'N/A'}","${o.totalAmount}","${o.status}","${new Date(o.createdAt).toLocaleDateString()}","${itemCount}"\n`;
    });

    res.header('Content-Type', 'text/csv');

    res.attachment(
      `orders_${new Date()
        .toISOString()
        .split('T')[0]}.csv`
    );

    return res.send(csv);

  } catch (error) {

    handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: 'EXPORT ORDERS FAILED'
    });

  }
};

function recalculateOrderStatus(order) {
    const nonCancelled = order.items.filter(i => i.status !== STATUS_CODES.ORDER_CANCELLED);

    if (nonCancelled.length === 0) {
        order.status = STATUS_CODES.ORDER_CANCELLED;
        return;
    }

    if (nonCancelled.every(i => i.status === STATUS_CODES.ORDER_DELIVERED)) {
        order.status = STATUS_CODES.ORDER_DELIVERED;
        if (!order.deliveredAt) order.deliveredAt = new Date();
        return;
    }

    const forwardStatuses = [STATUS_CODES.ORDER_PROCESSING, STATUS_CODES.ORDER_SHIPPED];
    const first = nonCancelled[0].status;
    if (forwardStatuses.includes(first) && nonCancelled.every(i => i.status === first)) {
        order.status = first;
        return;
    }

}

async function refundCancelledItems(order, cancelledItems) {
    if (!cancelledItems.length) return;

    // Nothing was collected for COD, or for a razorpay order that never
    // actually succeeded — skip refund in those cases.
    const paymentCaptured =
        order.paymentMethod === 'wallet' ||
        (order.paymentMethod === 'razorpay' && order.paymentDetails?.status === 'Success');

    if (!paymentCaptured) return;

    const refundAmount = cancelledItems.reduce(
        (sum, item) => sum + (item.price * item.quantity),
        0
    );
    if (refundAmount <= 0) return;

    const wallet = await Wallet.findOneAndUpdate(
        { user: order.user },
        { $inc: { balance: refundAmount } },
        { new: true, upsert: true }
    );

    wallet.transactions.push({
        type: "credit",
        amount: refundAmount,
        description: `Refund for cancelled item(s) in order #${order.orderId}`,
        orderId: order._id,
        balanceAfter: wallet.balance
    });
    await wallet.save();

    // Audit trail, one Refund record per cancelled item — mirrors how
    // refundController.js already tracks refunds, so both flows show up
    // consistently in the admin Refunds page.
    for (const item of cancelledItems) {
        await Refund.create({
            order: order._id,
            user: order.user,
            product: item.product,
            orderId: order.orderId,
            productName: item.variantName || 'Product',
            amount: item.price * item.quantity,
            reason: item.cancellationReason || 'Cancelled by Admin',
            status: 'Refunded',
            adminStatus: 'Refunded',
            adminNotes: 'Auto-refunded on cancellation'
        });
    }
}