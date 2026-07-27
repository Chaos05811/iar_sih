import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { ERROR_CODES } from "../../config/constants.js";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { normalizeEmail, usersCollection } from "../../utils/firestoreRefs.js";
import { userFromSnap } from "../../utils/firestoreLoaders.js";
import { HttpError } from "../../utils/httpError.js";
import { publicUser } from "../../utils/serializers.js";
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

    const existingSnap = await usersCollection.doc(email).get();
    const existing = userFromSnap(existingSnap);
    const now = FieldValue.serverTimestamp();

    await usersCollection.doc(email).set(
      {
        email,
        firebaseUid: req.auth!.firebaseUid,
        name: req.body.name,
        sem: req.body.sem,
        branch: req.body.branch,
        gender: req.body.gender,
        phone_no: req.body.phone_no,
        agentCardId: existing?.agentCardId ?? null,
        role: existing?.role ?? "INDIVIDUAL",
        teamId: existing?.teamId ?? null,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now
      },
      { merge: true }
    );

    const updated = userFromSnap(await usersCollection.doc(email).get());
    sendData(res, publicUser(updated!), 201);
  } catch (error) {
    next(error);
  }
});
