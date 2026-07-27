import type { NextFunction, Request, Response } from "express";
import type { ZodSchema } from "zod";
import { ERROR_CODES } from "../config/constants.js";
import { HttpError } from "../utils/httpError.js";

type Schemas = {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
};

export function validate(schemas: Schemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body);
      if (schemas.query) req.query = schemas.query.parse(req.query);
      if (schemas.params) req.params = schemas.params.parse(req.params);
      next();
    } catch (error) {
      next(new HttpError(400, ERROR_CODES.BAD_REQUEST, "Invalid request payload."));
    }
  };
}
