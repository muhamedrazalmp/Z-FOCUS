import Contact from "../../../models/Contact.js";
import { STATUS_CODES, STATUS_MESSAGES } from "../../../utils/statusCodes.js";
import handleError from "../../../utils/handleError.js";

export const getAboutPage = async (req, res) => {
  try {
    return res
      .status(STATUS_CODES.OK)
      .render("user/home/About");

  } catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};


export const getContactPage = async (req, res) => {
  try {
    return res
      .status(STATUS_CODES.OK)
      .render("user/home/contact");

  } catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};


export const createContactRequest = async (req, res) => {
  try {
    const {
      name,
      email,
      phone,
      subject,
      message
    } = req.body;

    await Contact.create({
      name,
      email,
      phone,
      subject,
      message
    });

    return res
      .status(STATUS_CODES.OK)
      .json({
        success: true,
        message: "Message sent successfully"
      });

  }catch (error) {
    return handleError(res, error, {
      statusCode: STATUS_CODES.INTERNAL_SERVER_ERROR,
      message: STATUS_MESSAGES.INTERNAL_ERROR
    });
  }
};