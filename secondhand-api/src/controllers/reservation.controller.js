import { reservationService } from "../services/reservation.service.js";
import { sendSuccess } from "../utils/response.js";

export const getMyReservations = async (req, res, next) => {
  try {
    sendSuccess(res, await reservationService.listMine(req.user, req.query));
  } catch (error) {
    next(error);
  }
};

export const acceptReservation = async (req, res, next) => {
  try {
    sendSuccess(res, await reservationService.accept(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};

export const rejectReservation = async (req, res, next) => {
  try {
    sendSuccess(res, await reservationService.reject(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};

export const cancelReservation = async (req, res, next) => {
  try {
    sendSuccess(res, await reservationService.cancel(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};

export const completeReservation = async (req, res, next) => {
  try {
    sendSuccess(res, await reservationService.complete(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};
