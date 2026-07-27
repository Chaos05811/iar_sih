import { Router } from "express";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { usersCollection } from "../../utils/firestoreRefs.js";
import { userFromSnap } from "../../utils/firestoreLoaders.js";
import { publicIndividual } from "../../utils/serializers.js";

export const openworldRouter = Router();

openworldRouter.get("/openworld", authMiddleware, requireUser, async (_req, res, next) => {
  try {
    const snapshot = await usersCollection.where("role", "==", "INDIVIDUAL").where("teamId", "==", null).get();
    const individuals = snapshot.docs.map(userFromSnap).filter((user) => Boolean(user));
    sendData(res, individuals.map((user) => publicIndividual(user!)));
  } catch (error) {
    next(error);
  }
});
