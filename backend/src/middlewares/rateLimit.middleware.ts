import type { NextFunction, Request, Response } from "express";
import { ERROR_CODES } from "../config/constants.js";
import { sendError } from "../utils/apiResponse.js";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

function prune(key: string, now: number) {
  const b = buckets.get(key);
  if (b && now >= b.resetAt) buckets.delete(key);
}

/**
 * In-memory sliding window limiter. Keyed by authenticated email when present.
 */
export function rateLimit(options: { windowMs: number; max: number; name: string }) {
  const { windowMs, max, name } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    const identity =
      req.auth?.email ||
      req.currentUser?.email ||
      req.ip ||
      req.socket.remoteAddress ||
      "anon";
    const key = `${name}:${String(identity).toLowerCase()}`;
    const now = Date.now();
    prune(key, now);

    let bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      sendError(res, 429, ERROR_CODES.FORBIDDEN, `Too many requests. Retry after ${retryAfter}s.`);
      return;
    }

    next();
  };
}

export const writeRateLimit = rateLimit({ windowMs: 60_000, max: 10, name: "write" });
export const readRateLimit = rateLimit({ windowMs: 60_000, max: 60, name: "read" });
