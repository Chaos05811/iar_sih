import { Router } from "express";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { readRateLimit } from "../../middlewares/rateLimit.middleware.js";
import {
  getCachedProblemStatements,
  setCachedProblemStatements
} from "../../cache/listCache.js";
import { sendData } from "../../utils/apiResponse.js";
import { problemStatementsCollection } from "../../utils/firestoreRefs.js";
import { publicProblemStatement, isProblemStatementLive } from "../../utils/serializers.js";
import type { ProblemStatementDoc } from "../../types/models.js";

export const problemStatementsRouter = Router();

/** Live problem statements for the Challenges screen (authenticated students). */
problemStatementsRouter.get(
  "/problem-statements",
  authMiddleware,
  requireUser,
  readRateLimit,
  async (_req, res, next) => {
    try {
      const cached = getCachedProblemStatements<ReturnType<typeof publicProblemStatement>[]>();
      if (cached) {
        sendData(res, cached);
        return;
      }

      const snapshot = await problemStatementsCollection.orderBy("createdAt", "desc").get();
      const items = snapshot.docs
        .map((doc) => {
          const ps = { id: doc.id, ...(doc.data() as Omit<ProblemStatementDoc, "id">) };
          if (!isProblemStatementLive(ps)) return null;
          return publicProblemStatement(ps);
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      setCachedProblemStatements(items);
      sendData(res, items);
    } catch (error) {
      next(error);
    }
  }
);
