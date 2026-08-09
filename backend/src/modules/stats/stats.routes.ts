import { Router } from "express";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { readRateLimit } from "../../middlewares/rateLimit.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { teamsCollection, usersCollection } from "../../utils/firestoreRefs.js";
import { teamFromSnap, userFromSnap } from "../../utils/firestoreLoaders.js";
import { deriveTeamState } from "../../utils/serializers.js";
import type { UserDoc } from "../../types/models.js";

export const statsRouter = Router();

type RegistrationStats = {
  registeredStudents: number;
  approvedTeams: number;
};

let statsCache: { at: number; value: RegistrationStats } | null = null;
const STATS_TTL_MS = 20_000;

statsRouter.get(
  "/stats/registration",
  authMiddleware,
  requireUser,
  readRateLimit,
  async (_req, res, next) => {
    try {
      if (statsCache && Date.now() - statsCache.at < STATS_TTL_MS) {
        sendData(res, statsCache.value);
        return;
      }

      const [usersSnap, teamsSnap] = await Promise.all([
        usersCollection.get(),
        teamsCollection.get()
      ]);

      const registeredStudents = usersSnap.docs.reduce((count, doc) => {
        const user = userFromSnap(doc) as UserDoc | null;
        if (!user) return count;
        if (user.role === "ADMIN") return count;
        return count + 1;
      }, 0);

      let approvedTeams = 0;
      for (const doc of teamsSnap.docs) {
        const team = teamFromSnap(doc);
        if (!team) continue;
        if (deriveTeamState(team) === "APPROVED" || team.status === "APPROVED") {
          approvedTeams += 1;
        }
      }

      const value: RegistrationStats = { registeredStudents, approvedTeams };
      statsCache = { at: Date.now(), value };
      sendData(res, value);
    } catch (error) {
      next(error);
    }
  }
);
