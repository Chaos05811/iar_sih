import type { NextFunction, Request, Response } from "express";
import { ERROR_CODES } from "../config/constants.js";
import { HttpError } from "../utils/httpError.js";
import { sendError } from "../utils/apiResponse.js";

export function notFoundMiddleware(req: Request, _res: Response, next: NextFunction) {
  next(new HttpError(404, ERROR_CODES.NOT_FOUND, `Route ${req.method} ${req.path} was not found.`));
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof HttpError) {
    sendError(res, error.status, error.code, error.message);
    return;
  }

  console.error(error);
  sendError(res, 500, ERROR_CODES.INTERNAL, "Something went wrong.");
}
