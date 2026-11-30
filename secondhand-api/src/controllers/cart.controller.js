import { cartService } from "../services/cart.service.js";
import { sendCreated, sendSuccess } from "../utils/response.js";

/*
 * El carrito. Todas las respuestas devuelven el carrito entero recalculado (artículos y totales): así el front
 * pinta siempre lo que dice la API, sin repetir las reglas.
 */

export const getCart = async (req, res, next) => {
  try {
    sendSuccess(res, await cartService.find(req.user));
  } catch (error) {
    next(error);
  }
};

export const addCartItem = async (req, res, next) => {
  try {
    sendCreated(res, await cartService.addItem(req.user, req.body));
  } catch (error) {
    next(error);
  }
};

export const updateCartItem = async (req, res, next) => {
  try {
    sendSuccess(res, await cartService.updateQuantity(req.user, req.params.id, req.body.quantity));
  } catch (error) {
    next(error);
  }
};

export const removeCartItem = async (req, res, next) => {
  try {
    sendSuccess(res, await cartService.removeItem(req.user, req.params.id));
  } catch (error) {
    next(error);
  }
};

export const removeUnavailableCartItems = async (req, res, next) => {
  try {
    sendSuccess(res, await cartService.removeUnavailable(req.user));
  } catch (error) {
    next(error);
  }
};

/** Pedir reserva: 201 con las reservas creadas y el carrito como queda. */
export const checkoutCart = async (req, res, next) => {
  try {
    sendCreated(res, await cartService.checkout(req.user, req.body));
  } catch (error) {
    next(error);
  }
};

export const clearCart = async (req, res, next) => {
  try {
    sendSuccess(res, await cartService.clear(req.user));
  } catch (error) {
    next(error);
  }
};
