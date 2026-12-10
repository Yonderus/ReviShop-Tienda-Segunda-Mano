import { shopService } from "../services/shop.service.js";
import { sendSuccess } from "../utils/response.js";

export const getShopProducts = async (req, res, next) => {
  try {
    sendSuccess(res, await shopService.listProducts(req.query, req.user ?? null));
  } catch (error) {
    next(error);
  }
};

export const getShopProduct = async (req, res, next) => {
  try {
    sendSuccess(res, await shopService.getProduct(req.params.slug));
  } catch (error) {
    next(error);
  }
};

export const getShopProductVariants = async (req, res, next) => {
  try {
    sendSuccess(res, await shopService.getProductVariants(req.params.slug));
  } catch (error) {
    next(error);
  }
};

export const getShopCategories = async (req, res, next) => {
  try {
    sendSuccess(res, await shopService.listCategories(req.user ?? null));
  } catch (error) {
    next(error);
  }
};

export const getShopSellers = async (_req, res, next) => {
  try {
    sendSuccess(res, await shopService.listSellers());
  } catch (error) {
    next(error);
  }
};

export const getShopLocations = async (req, res, next) => {
  try {
    sendSuccess(res, await shopService.listLocations(req.user ?? null));
  } catch (error) {
    next(error);
  }
};
