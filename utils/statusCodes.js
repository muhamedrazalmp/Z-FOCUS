// HTTP Status Codes for Z-FOCUS Application

export const STATUS_CODES = {
  // Success Codes
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  
  // Redirection Codes
  FOUND: 302,
  
  // Client Error Codes
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  
  // Server Error Codes
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503,
  
  // Custom Application Status Codes
  // Order Status
  ORDER_PENDING: 'Pending',
  ORDER_PROCESSING: 'Processing',
  ORDER_SHIPPED: 'Shipped',
  ORDER_DELIVERED: 'Delivered',
  ORDER_CANCELLED: 'Cancelled',
  ORDER_RETURN_REQUESTED: 'Return Requested',
  ORDER_RETURNED: 'Returned',
  ORDER_PARTIALLY_CANCELLED: 'Partially Cancelled',
  
  // Payment Status
  PAYMENT_PENDING: 'Pending',
  PAYMENT_COMPLETED: 'Completed',
  PAYMENT_FAILED: 'Failed',
  PAYMENT_REFUNDED: 'Refunded',
  
  // Product Status
  PRODUCT_ACTIVE: 'Active',
  PRODUCT_INACTIVE: 'Inactive',
  PRODUCT_OUT_OF_STOCK: 'Out of Stock',
  PRODUCT_DELETED: 'Deleted',
  
  // User Status
  USER_ACTIVE: 'Active',
  USER_INACTIVE: 'Inactive',
  USER_BLOCKED: 'Blocked',
  USER_VERIFIED: 'Verified',
  USER_UNVERIFIED: 'Unverified',
  
  // Cart Item Status
  CART_ITEM_ACTIVE: 'Active',
  CART_ITEM_CANCELLED: 'Cancelled',
  
  // Address Status
  ADDRESS_DEFAULT: 'Default',
  ADDRESS_SECONDARY: 'Secondary',
  
  // Email Status
  EMAIL_VERIFIED: 'Verified',
  EMAIL_UNVERIFIED: 'Unverified',
  EMAIL_PENDING: 'Pending'
};

// Status Messages
export const STATUS_MESSAGES = {
  // Success Messages
  SUCCESS: 'Operation completed successfully',
  CREATED: 'Resource created successfully',
  UPDATED: 'Resource updated successfully',
  DELETED: 'Resource deleted successfully',
  
  // Error Messages
  NOT_FOUND: 'Resource not found',
  UNAUTHORIZED: 'Unauthorized access',
  FORBIDDEN: 'Access forbidden',
  BAD_REQUEST: 'Bad request',
  INTERNAL_ERROR: 'Internal server error',
  VALIDATION_ERROR: 'Validation failed',
  
  // Order Messages
  ORDER_PLACED: 'Order placed successfully',
  ORDER_CANCELLED: 'Order cancelled successfully',
  ORDER_PROCESSED: 'Order processed successfully',
  ORDER_SHIPPED: 'Order shipped successfully',
  ORDER_DELIVERED: 'Order delivered successfully',
  
  // Payment Messages
  PAYMENT_SUCCESS: 'Payment completed successfully',
  PAYMENT_FAILED: 'Payment failed',
  PAYMENT_REFUNDED: 'Payment refunded successfully',
  
  // User Messages
  LOGIN_SUCCESS: 'Login successful',
  LOGOUT_SUCCESS: 'Logout successful',
  REGISTER_SUCCESS: 'Registration successful',
  PROFILE_UPDATED: 'Profile updated successfully',
  
  // Cart Messages
  CART_UPDATED: 'Cart updated successfully',
  ITEM_ADDED: 'Item added to cart',
  ITEM_REMOVED: 'Item removed from cart',
  CART_CLEARED: 'Cart cleared successfully',
  
  // Product Messages
  PRODUCT_ADDED: 'Product added successfully',
  PRODUCT_UPDATED: 'Product updated successfully',
  PRODUCT_DELETED: 'Product deleted successfully',
  OUT_OF_STOCK: 'Product out of stock'
};

export default { STATUS_CODES, STATUS_MESSAGES };
