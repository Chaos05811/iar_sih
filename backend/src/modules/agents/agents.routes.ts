import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { ERROR_CODES } from "../../config/constants.js";
import { invalidateUser, setCachedUser } from "../../cache/authCache.js";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { HttpError } from "../../utils/httpError.js";
import { usersCollection } from "../../utils/firestoreRefs.js";
import { publicUser } from "../../utils/serializers.js";

export const agentsRouter = Router();

const claimParamsSchema = z.object({
  cardId: z.string().min(1).max(32)
});

/** Availability probe — cards are not exclusive; always empty locks. */
agentsRouter.get("/agents", authMiddleware, requireUser, async (_req, res, next) => {
  try {
    sendData(res, { locks: [] });
  } catch (error) {
    next(error);
  }
});

/** Assign selected agent card to the user (shared — no global lock). */
agentsRouter.post(
  "/agents/:cardId/claim",
  authMiddleware,
  requireUser,
  validate({ params: claimParamsSchema }),
  async (req, res, next) => {
    try {
      const user = req.currentUser!;
      const { cardId } = req.params as { cardId: string };

      await usersCollection.doc(user.email).update({
        agentCardId: cardId,
        updatedAt: FieldValue.serverTimestamp()
      });

      const updated = { ...user, agentCardId: cardId, updatedAt: new Date() };
      invalidateUser(user.email);
      setCachedUser(updated);
      sendData(res, publicUser(updated));
    } catch (error) {
      next(error);
    }
  }
);
