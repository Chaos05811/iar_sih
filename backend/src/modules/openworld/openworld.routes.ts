import { Router } from "express";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { readRateLimit } from "../../middlewares/rateLimit.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { usersCollection } from "../../utils/firestoreRefs.js";
import { userFromSnap } from "../../utils/firestoreLoaders.js";
import { publicIndividual } from "../../utils/serializers.js";
import { getCachedOpenworld, setCachedOpenworld } from "../../cache/listCache.js";

export const openworldRouter = Router();

openworldRouter.get("/openworld", authMiddleware, requireUser, readRateLimit, async (_req, res, next) => {
  try {
    const cached = getCachedOpenworld<ReturnType<typeof publicIndividual>[]>();
    if (cached) {
      sendData(res, cached);
      return;
    }

    const snapshot = await usersCollection.where("role", "==", "INDIVIDUAL").where("teamId", "==", null).get();
    const individuals = snapshot.docs.map(userFromSnap).filter((user) => Boolean(user));
    const payload = individuals.map((user) => publicIndividual(user!));
    setCachedOpenworld(payload);
    sendData(res, payload);
  } catch (error) {
    next(error);
  }
});
