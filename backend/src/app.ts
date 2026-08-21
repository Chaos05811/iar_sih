import express from "express";
import cors from "cors";
import helmet from "helmet";
import { corsOrigins, env } from "./config/env.js";
import { appCheckMiddleware } from "./middlewares/appCheck.middleware.js";
import { errorHandler, notFoundMiddleware } from "./middlewares/errorHandler.middleware.js";
import { requestLogger } from "./middlewares/requestLogger.middleware.js";
import { authMiddleware, requireUser } from "./middlewares/auth.middleware.js";
import { sendData } from "./utils/apiResponse.js";
import { ERROR_CODES } from "./config/constants.js";
import { HttpError } from "./utils/httpError.js";
import { teamFromSnap } from "./utils/firestoreLoaders.js";
import { teamsCollection } from "./utils/firestoreRefs.js";
import {
  PPT_TEMPLATE_FILE_NAME,
  VENUE_SHEET_FILE_NAME,
  createPptTemplateDownloadUrl,
  createVenueSheetDownloadUrl
} from "./utils/storage.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { agentsRouter } from "./modules/agents/agents.routes.js";
import { announcementsRouter } from "./modules/announcements/announcements.routes.js";
import { openworldRouter } from "./modules/openworld/openworld.routes.js";
import { problemStatementsRouter } from "./modules/problemStatements/problemStatements.routes.js";
import { profileRouter } from "./modules/profile/profile.routes.js";
import { statsRouter } from "./modules/stats/stats.routes.js";
import { teamsRouter } from "./modules/teams/teams.routes.js";

export const app = express();

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      const allowed = corsOrigins();
      if (!origin || allowed.includes(origin) || allowed.includes("*")) {
        callback(null, true);
        return;
      }
      callback(new Error(`CORS blocked for origin ${origin}`));
    },
    credentials: true,
    exposedHeaders: ["X-Presentation-Count", "Content-Disposition"]
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(requestLogger);
app.use(appCheckMiddleware);

app.get("/health", (_req, res) => {
  sendData(res, { ok: true, service: "iar-sih-backend", port: env.PORT });
});

/** Registered on app (not a nested router) so it cannot 404 as an unmatched /teams/:id. */
app.get("/teams/ppt-template/download-url", authMiddleware, requireUser, async (req, res, next) => {
  try {
    const user = req.currentUser!;
    const team = user.teamId ? teamFromSnap(await teamsCollection.doc(user.teamId).get()) : null;
    const isTeamLeader = Boolean(team && team.leaderEmail === user.email);
    if (user.role !== "LEADER" && !isTeamLeader) {
      throw new HttpError(
        403,
        ERROR_CODES.FORBIDDEN,
        "Only the team leader can download the PPT template."
      );
    }
    const downloadUrl = await createPptTemplateDownloadUrl();
    sendData(res, {
      downloadUrl,
      fileName: PPT_TEMPLATE_FILE_NAME
    });
  } catch (error) {
    next(error);
  }
});

/** Venue sheet — any signed-in player; Challenges UI only. */
app.get("/venue/download-url", authMiddleware, requireUser, async (_req, res, next) => {
  try {
    const downloadUrl = await createVenueSheetDownloadUrl();
    sendData(res, {
      downloadUrl,
      fileName: VENUE_SHEET_FILE_NAME
    });
  } catch (error) {
    next(error);
  }
});

app.use(profileRouter);
app.use(agentsRouter);
app.use(teamsRouter);
app.use(openworldRouter);
app.use(announcementsRouter);
app.use(problemStatementsRouter);
app.use(statsRouter);
app.use(adminRouter);

app.use(notFoundMiddleware);
app.use(errorHandler);
