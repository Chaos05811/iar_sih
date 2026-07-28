import type { NextFunction, Request, Response } from "express";
import type { Role } from "../config/constants.js";
import { ERROR_CODES } from "../config/constants.js";
import { HttpError } from "../utils/httpError.js";

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      next(new HttpError(401, ERROR_CODES.UNAUTHORIZED, "Create a profile before using this route."));
      return;
    }

    if (!roles.includes(req.currentUser.role)) {
      next(new HttpError(403, ERROR_CODES.FORBIDDEN, "You do not have access to this route."));
      return;
    }

    next();
  };
}
