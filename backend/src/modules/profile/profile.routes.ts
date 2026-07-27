import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { normalizeEmail, usersCollection } from "../../utils/firestoreRefs.js";
import { userFromSnap } from "../../utils/firestoreLoaders.js";
import { publicUser } from "../../utils/serializers.js";
import { profileSchema } from "./profile.validation.js";

export const profileRouter = Router();

profileRouter.get("/me", authMiddleware, requireUser, (req, res) => {
  sendData(res, publicUser(req.currentUser!));
});

profileRouter.post("/profile", authMiddleware, validate({ body: profileSchema }), async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const existingSnap = await usersCollection.doc(email).get();
    const existing = userFromSnap(existingSnap);
    const now = FieldValue.serverTimestamp();

    await usersCollection.doc(email).set(
      {
        email,
        firebaseUid: req.auth!.firebaseUid,
        name: req.body.name,
        sem: req.body.sem,
        dept: req.body.dept,
        gender: req.body.gender,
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
