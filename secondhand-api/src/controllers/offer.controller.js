import { offerService } from "../services/offer.service.js";
import { sendCreated, sendSuccess } from "../utils/response.js";

export const createOffer = async (req, res, next) => {
  try {
    sendCreated(res, await offerService.create(req.user, req.body));
  } catch (error) {
    next(error);
  }
};

export const getMyOffers = async (req, res, next) => {
  try {
    sendSuccess(res, await offerService.listMine(req.user, req.query));
  } catch (error) {
    next(error);
  }
};

export const getOffer = async (req, res, next) => {
  try {
    sendSuccess(res, await offerService.findById(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};

export const acceptOffer = async (req, res, next) => {
  try {
    sendSuccess(res, await offerService.accept(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};

export const rejectOffer = async (req, res, next) => {
  try {
    sendSuccess(res, await offerService.reject(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};

export const withdrawOffer = async (req, res, next) => {
  try {
    sendSuccess(res, await offerService.withdraw(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
};
