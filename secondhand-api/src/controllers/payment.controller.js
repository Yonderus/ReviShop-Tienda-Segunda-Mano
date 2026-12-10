import { PAYMENT_RESULT } from "../constants/payment.constants.js";
import { paymentService } from "../services/payment.service.js";
import { sendSuccess } from "../utils/response.js";

export const getPaymentConfig = async (_req, res, next) => {
  try {
    sendSuccess(res, paymentService.config());
  } catch (error) {
    next(error);
  }
};

export const createPaymentIntent = async (req, res, next) => {
  try {
    sendSuccess(res, await paymentService.createIntent(req.params.orderId, req.user));
  } catch (error) {
    next(error);
  }
};

/** 200 con el resultado; 202 si Stripe aún lo está procesando. */
export const confirmPayment = async (req, res, next) => {
  try {
    const data = await paymentService.confirm(req.params.orderId, req.user);
    sendSuccess(res, data, data.result === PAYMENT_RESULT.PROCESSING ? 202 : 200);
  } catch (error) {
    next(error);
  }
};

/** El cuerpo llega sin parsear (`express.raw`): la firma de Stripe se calcula sobre los bytes exactos. */
export const stripeWebhook = async (req, res, next) => {
  try {
    sendSuccess(res, await paymentService.handleWebhook(req.body, req.get("Stripe-Signature")));
  } catch (error) {
    next(error);
  }
};
