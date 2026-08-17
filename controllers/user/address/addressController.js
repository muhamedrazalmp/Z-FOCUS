import Address from "../../../models/Address.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";
import checkPincode  from "../../../utils/checkPincode.js";
import { isDuplicateAddress } from "../../../service/user/address.service.js";



const getAddressPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
      return res.redirect('/login');
    }

    const { from } = req.query;

    const addresses = await Address
      .find({ user: userId })
      .sort({ isDefault: -1, createdAt: -1 });

    return res.status(STATUS_CODES.OK).render('user/home/address', {
      addresses,
      from: from || ''
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: null,
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD ADDRESSES"
    });
  }
};

const getAddAddressPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    if (!userId) {
      return res.redirect('/login');
    }

    const { from } = req.query;
    return res.status(STATUS_CODES.OK).render('user/home/add-address', {
      from: from || '',
      messages: req.flash()
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: null,
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD ADD ADDRESS PAGE"
    });
  }
};

const createAddress = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    if (!userId) {
      return res.redirect('/login');
    }

    const { label, fullName, phone, street, city, state, pincode, country, isDefault, from } = req.body;

    if (!fullName || !phone || !street || !city || !state || !pincode || !country || !label) {
      req.flash('error', 'All fields are required');
      return res.redirect('/add-address');
    }

    if (!/^\d{6}$/.test(pincode)) {
      req.flash('error', 'Invalid pincode format');
      return res.redirect('/add-address');
    }

    if (phone) {
      const phoneRegex = /^(?:\+91|0)?[6-9]\d{9}$/;
      if (!phoneRegex.test(phone)) {
        req.flash('error', 'Please enter a valid phone number');
        return res.redirect('/add-address');
      }
    }

    const pincodeData = await checkPincode(pincode);
    if (!pincodeData) {
      req.flash("error", "Invalid or non-existent pincode");
      return res.redirect("/add-address");
    }

    const correctedCity = pincodeData.city;
    const correctedState = pincodeData.state;

    const duplicate = await isDuplicateAddress(userId, {
      fullName, phone, street, city: correctedCity, state: correctedState, pincode, country
    });

    if (duplicate) {
      req.flash('error', 'This address already exists in your address book');
      return res.redirect('/add-address');
    }

    if (isDefault) {
      await Address.updateMany(
        { user: userId },
        { $set: { isDefault: false } }
      );
    }

    await Address.create({
      user: userId,
      label,
      fullName,
      phone,
      street,
      city: correctedCity,
      state: correctedState,
      pincode,
      country,
      isDefault: !!isDefault
    });

    req.flash('success', 'Address added successfully');
    return res.redirect(from === "checkout" ? "/checkout" : "/address");

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/add-address",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO ADD ADDRESS"
    });
  }
};

const getEditAddressPage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    if (!userId) {
      return res.redirect('/login');
    }

    const { from } = req.query;
    const { id } = req.params;

    const address = await Address.findOne({ _id: id, user: userId });
    if (!address) {
      req.flash('error', 'Address not found');
      return res.redirect('/address');
    }

    return res.status(STATUS_CODES.OK).render('user/home/edit-address', {
      address,
      from: from || ''
    });

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/address",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO LOAD EDIT ADDRESS PAGE"
    });
  }
};

const updateAddress = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;
    if (!userId) return res.redirect("/login");

    const { id } = req.params;
    const { from, label, fullName, phone, street, pincode, country, isDefault } = req.body;

    const address = await Address.findOne({ _id: id, user: userId });
    if (!address) {
      req.flash('error', 'Address not found');
      return res.redirect("/address");
    }

    if (!label || !fullName || !phone || !street || !pincode) {
      req.flash('error', 'All fields are required');
      return res.redirect(`/edit-address/${id}`);
    }

    if (!/^\d{6}$/.test(pincode)) {
      req.flash('error', 'Invalid pincode format');
      return res.redirect(`/edit-address/${id}`);
    }

    const phoneRegex = /^(?:\+91|0)?[6-9]\d{9}$/;
    if (!phoneRegex.test(phone)) {
      req.flash('error', 'Please enter a valid phone number');
      return res.redirect(`/edit-address/${id}`);
    }

    const pincodeData = await checkPincode(pincode);
    if (!pincodeData) {
      req.flash("error", "Invalid or non-existent pincode");
      return res.redirect(`/edit-address/${id}`);
    }

    const resolvedCountry = country || "India";

    const duplicate = await isDuplicateAddress(userId, {
      fullName, phone, street, city: pincodeData.city, state: pincodeData.state, pincode, country: resolvedCountry
    }, id); // exclude the address being edited

    if (duplicate) {
      req.flash('error', 'This address already exists in your address book');
      return res.redirect(`/edit-address/${id}`);
    }

    if (isDefault) {
      await Address.updateMany(
        { user: userId },
        { $set: { isDefault: false } }
      );
    }

    address.label = label;
    address.fullName = fullName;
    address.phone = phone;
    address.street = street;
    address.pincode = pincode;
    address.city = pincodeData.city;
    address.state = pincodeData.state;
    address.country = resolvedCountry;
    address.isDefault = !!isDefault;

    await address.save();

    req.flash('success', 'Address updated successfully');
    return res.redirect(from === "checkout" ? "/checkout" : "/address");

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/address",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO EDIT ADDRESS"
    });
  }
};

const deleteAddress = async (req, res) => {
  try {
    const { id } = req.params;
    const { from } = req.query;

    const userId = req.session.user?.id || req.user?._id;
    if (!userId) return res.redirect('/login');

    const address = await Address.findOne({ _id: id, user: userId });

    if (!address) {
      req.flash('error', 'Address not found');
      return res.redirect(from === 'checkout' ? '/checkout' : '/address');
    }

    if (address.isDefault) {
      req.flash('error', `You can't delete your default address`);
      return res.redirect(from === 'checkout' ? '/checkout' : '/address');
    }

    await Address.deleteOne({ _id: id });

    req.flash('success', 'Address deleted');
    return res.redirect(from === 'checkout' ? '/checkout' : '/address');

  } catch (error) {
    return handleError(res, error, {
      redirectPath: "/address",
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: "FAILED TO DELETE ADDRESS"
    });
  }
};

const validateDuplicateAddress = async (req, res) => {
  try {
    const { fullName, phone, street, city, state, pincode, country, excludeId } = req.body;
    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
      return res.status(STATUS_CODES.OK).json({ exists: false });
    }

    let checkCity = city;
    let checkState = state;

    if (pincode && /^\d{6}$/.test(pincode)) {
      const pincodeData = await checkPincode(pincode);
      if (pincodeData) {
        checkCity = pincodeData.city;
        checkState = pincodeData.state;
      }
    }

    const duplicate = await isDuplicateAddress(userId, {
      fullName, phone, street, city: checkCity, state: checkState, pincode, country
    }, excludeId || null);

    if (duplicate) {
      return res.status(STATUS_CODES.OK).json({
        exists: true,
        message: 'This address already exists in your address book.'
      });
    }

    return res.status(STATUS_CODES.OK).json({ exists: false });

  } catch (error) {
    console.error('Check duplicate address error:', error);
    return res.status(STATUS_CODES.OK).json({ exists: false });
  }
};

const validatePincode = async (req, res) => {
  try {
    const { pincode } = req.params;

    if (!/^\d{6}$/.test(pincode)) {
      return res.status(STATUS_CODES.OK).json({ success: false, message: "Invalid pincode format" });
    }

    const response = await fetch(`https://api.postalpincode.in/pincode/${pincode}`);
    const data = await response.json();

    if (!data || !data.length || data[0].Status !== "Success" || !data[0].PostOffice?.length) {
      return res.status(STATUS_CODES.OK).json({ success: false, message: "Pincode not found" });
    }

    const postOffice = data[0].PostOffice[0];

    return res.status(STATUS_CODES.OK).json({
      success: true,
      city: postOffice.Block || postOffice.Name,
      state: postOffice.State
    });

  } catch (error) {
    console.error('Validate pincode error:', error);
    return res.status(STATUS_CODES.OK).json({ success: false, message: "Server error" });
  }
};


export {
  getAddressPage,
  getAddAddressPage,
  createAddress,
  getEditAddressPage,
  updateAddress,
  deleteAddress,
  validateDuplicateAddress,
  validatePincode
};