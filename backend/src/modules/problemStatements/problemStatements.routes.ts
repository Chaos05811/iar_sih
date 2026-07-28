import { Router } from "express";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { readRateLimit } from "../../middlewares/rateLimit.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { problemStatementsCollection } from "../../utils/firestoreRefs.js";
import { publicProblemStatement } from "../../utils/serializers.js";
import type { ProblemStatementDoc } from "../../types/models.js";

export const problemStatementsRouter = Router();

/** Public list for future Challenges screen (any authenticated user). */
problemStatementsRouter.get(
  "/problem-statements",
  authMiddleware,
  requireUser,
  readRateLimit,
  async (_req, res, next) => {
    try {
      const snapshot = await problemStatementsCollection.orderBy("createdAt", "desc").get();
      const items = snapshot.docs.map((doc) =>
        publicProblemStatement({ id: doc.id, ...(doc.data() as Omit<ProblemStatementDoc, "id">) })
      );
      sendData(res, items);
    } catch (error) {
      next(error);
    }
  }
);
