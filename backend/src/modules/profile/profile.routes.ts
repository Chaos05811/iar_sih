import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { ERROR_CODES } from "../../config/constants.js";
import { setCachedUser, invalidateUser } from "../../cache/authCache.js";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { normalizeEmail, usersCollection } from "../../utils/firestoreRefs.js";
import { HttpError } from "../../utils/httpError.js";
import { publicUser } from "../../utils/serializers.js";
import type { UserDoc } from "../../types/models.js";
import { profileSchema } from "./profile.validation.js";

export const profileRouter = Router();

profileRouter.get("/me", authMiddleware, requireUser, (req, res) => {
  sendData(res, publicUser(req.currentUser!));
});

profileRouter.post("/profile", authMiddleware, validate({ body: profileSchema }), async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (email !== req.auth!.email) {
      throw new HttpError(403, ERROR_CODES.FORBIDDEN, "Profile email must match the authenticated user.");
    }

    if (req.currentUser) {
      throw new HttpError(
        409,
        ERROR_CODES.CONFLICT,
        "This email is already registered. Sign in instead."
      );
    }
    const now = new Date();

    const merged: UserDoc = {
      id: email,
      email,
      firebaseUid: req.auth!.firebaseUid,
      name: req.body.name,
      sem: req.body.sem,
      branch: req.body.branch,
      gender: req.body.gender,
      phone_no: req.body.phone_no,
      agentCardId: null,
      role: "INDIVIDUAL",
      teamId: null,
      createdAt: now,
      updatedAt: now
    };

    await usersCollection.doc(email).set({
      email: merged.email,
      firebaseUid: merged.firebaseUid,
      name: merged.name,
      sem: merged.sem,
      branch: merged.branch,
      gender: merged.gender,
      phone_no: merged.phone_no,
      agentCardId: null,
      role: "INDIVIDUAL",
      teamId: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });

    invalidateUser(email);
    setCachedUser(merged);
    sendData(res, publicUser(merged), 201);
  } catch (error) {
    next(error);
  }
});
