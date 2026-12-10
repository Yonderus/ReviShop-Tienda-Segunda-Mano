import { orderService } from "../services/order.service.js";
import { expectedVersionOf } from "../utils/ifMatch.js";
import { sendCreated, sendSuccess } from "../utils/response.js";

/** «Comprar ya»: 201 con el pedido pendiente de pago y el carrito como queda. */
export const checkout = async (req, res, next) => {
  try {
    const options = { idempotencyKey: req.get("Idempotency-Key"), expectedVersion: expectedVersionOf(req) };
    sendCreated(res, await orderService.checkout(req.user, req.body, options));
  } catch (error) {
    next(error);
  }
};

export const getMyOrders = async (req, res, next) => {
  try {
    sendSuccess(res, await orderService.listMine(req.user, req.query));
  } catch (error) {
    next(error);
  }
};

export const getOrder = async (req, res, next) => {
  try {
    sendSuccess(res, await orderService.findById(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};

export const cancelOrder = async (req, res, next) => {
  try {
    sendSuccess(res, await orderService.cancel(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};
