import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { ERROR_CODES } from "../../config/constants.js";
import { firestore } from "../../config/firestore.js";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { HttpError } from "../../utils/httpError.js";
import { agentLocksCollection, usersCollection } from "../../utils/firestoreRefs.js";
import { userFromSnap } from "../../utils/firestoreLoaders.js";
import { publicUser } from "../../utils/serializers.js";

export const agentsRouter = Router();

const claimParamsSchema = z.object({
  cardId: z.string().min(1).max(32)
});

agentsRouter.get("/agents", authMiddleware, requireUser, async (_req, res, next) => {
  try {
    const snapshot = await agentLocksCollection.get();
    const locks = snapshot.docs.map((doc) => ({
      cardId: doc.id,
      email: (doc.data() as { email?: string }).email ?? null
    }));
    sendData(res, { locks });
  } catch (error) {
    next(error);
  }
});

agentsRouter.post(
  "/agents/:cardId/claim",
  authMiddleware,
  requireUser,
  validate({ params: claimParamsSchema }),
  async (req, res, next) => {
    try {
      const email = req.currentUser!.email;
      const { cardId } = req.params as { cardId: string };

      await firestore.runTransaction(async (tx) => {
        const userRef = usersCollection.doc(email);
        const lockRef = agentLocksCollection.doc(cardId);
        const [userSnap, lockSnap] = await Promise.all([tx.get(userRef), tx.get(lockRef)]);
        const user = userFromSnap(userSnap);

        if (!user) {
          throw new HttpError(401, ERROR_CODES.UNAUTHORIZED, "Create a profile before claiming an agent card.");
        }

        if (user.agentCardId && user.agentCardId !== cardId) {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "You already locked an agent card.");
        }

        if (lockSnap.exists) {
          const owner = (lockSnap.data() as { email?: string }).email;
          if (owner && owner !== email) {
            throw new HttpError(409, ERROR_CODES.CONFLICT, "This agent card is already locked by another player.");
          }
        }

        const now = FieldValue.serverTimestamp();
        tx.set(lockRef, { email, claimedAt: now }, { merge: true });
        tx.update(userRef, { agentCardId: cardId, updatedAt: now });
      });

      const updated = userFromSnap(await usersCollection.doc(email).get());
      sendData(res, publicUser(updated!));
    } catch (error) {
      next(error);
    }
  }
);
