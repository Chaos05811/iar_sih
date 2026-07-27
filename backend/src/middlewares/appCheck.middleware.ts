import type { NextFunction, Request, Response } from "express";
import { ERROR_CODES } from "../config/constants.js";
import { env } from "../config/env.js";
import { getFirebaseAdmin } from "../config/firebase.js";
import { HttpError } from "../utils/httpError.js";

export async function appCheckMiddleware(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!env.APP_CHECK_ENABLED) {
      next();
      return;
    }

    const token = req.header("x-firebase-appcheck");
    if (!token) {
      throw new HttpError(401, ERROR_CODES.UNAUTHORIZED, "Missing App Check token.");
    }

    await getFirebaseAdmin().appCheck().verifyToken(token);
    next();
  } catch (error) {
    next(error);
  }
}
