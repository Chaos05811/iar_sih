import type { NextFunction, Request, Response } from "express";
import { ERROR_CODES, IAR_EMAIL_ERROR } from "../config/constants.js";
import { env } from "../config/env.js";
import { getFirebaseAdmin } from "../config/firebase.js";
import { HttpError } from "../utils/httpError.js";
import { sendError } from "../utils/apiResponse.js";
import { isAllowedIarEmail, normalizeEmail, usersCollection } from "../utils/firestoreRefs.js";
import { userFromSnap } from "../utils/firestoreLoaders.js";
import { getCachedToken, getCachedUser, setCachedToken, setCachedUser } from "../cache/authCache.js";

export async function authMiddleware(req: Request, _res: Response, next: NextFunction) {
  const started = Date.now();
  try {
    const token = req.header("authorization")?.replace(/^Bearer\s+/i, "");

    if (token) {
      const cached = getCachedToken(token);
      if (cached) {
        req.auth = {
          firebaseUid: cached.uid,
          email: cached.email
        };
      } else {
        const decoded = await getFirebaseAdmin().auth().verifyIdToken(token, true);
        if (!decoded.email) {
          throw new HttpError(401, ERROR_CODES.UNAUTHORIZED, "Firebase token is missing an email.");
        }

        const email = normalizeEmail(decoded.email);
        if (!isAllowedIarEmail(email)) {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, IAR_EMAIL_ERROR);
        }

        req.auth = {
          firebaseUid: decoded.uid,
          email
        };
        setCachedToken(token, {
          uid: decoded.uid,
          email,
          exp: typeof decoded.exp === "number" ? decoded.exp : Math.floor(Date.now() / 1000) + 3600
        });
      }
    } else if (env.AUTH_BYPASS_ENABLED) {
      const email = normalizeEmail(req.header("x-dev-email") ?? env.DEV_USER_EMAIL);
      if (!isAllowedIarEmail(email)) {
        throw new HttpError(403, ERROR_CODES.FORBIDDEN, IAR_EMAIL_ERROR);
      }

      req.auth = {
        firebaseUid: req.header("x-dev-user") ?? req.header("x-dev-firebase-uid") ?? env.DEV_USER_FIREBASE_UID,
        email
      };
    } else {
      throw new HttpError(401, ERROR_CODES.UNAUTHORIZED, "Missing bearer token.");
    }

    const email = req.auth.email!;
    const cachedUser = getCachedUser(email);
    if (cachedUser) {
      req.currentUser = cachedUser;
    } else {
      const userSnap = await usersCollection.doc(email).get();
      const user = userFromSnap(userSnap) ?? undefined;
      if (user) setCachedUser(user);
      req.currentUser = user;
    }

    console.log(
      `[auth] ${req.method} ${req.path} email=${req.auth.email} profile=${Boolean(req.currentUser)} ${Date.now() - started}ms`
    );

    next();
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "";
    if (
      code === "auth/id-token-revoked" ||
      code === "auth/user-disabled" ||
      code === "auth/user-not-found" ||
      code === "auth/argument-error"
    ) {
      console.error(`[auth] ${req.method} ${req.path} failed after ${Date.now() - started}ms`, error);
      next(new HttpError(401, ERROR_CODES.UNAUTHORIZED, "Your session was revoked. Please sign in again."));
      return;
    }
    console.error(`[auth] ${req.method} ${req.path} failed after ${Date.now() - started}ms`, error);
    next(error);
  }
}

export function requireUser(req: Request, _res: Response, next: NextFunction) {
  if (!req.currentUser) {
    next(new HttpError(401, ERROR_CODES.UNAUTHORIZED, "Create a profile before using this route."));
    return;
  }

  next();
}

export function optionalAuthErrorHandler(error: Error, _req: Request, res: Response, next: NextFunction) {
  if (error instanceof HttpError && error.status === 401) {
    sendError(res, error.status, error.code, error.message);
    return;
  }

  next(error);
}
