import express from "express";
import cors from "cors";
import helmet from "helmet";
import { corsOrigins, env } from "./config/env.js";
import { appCheckMiddleware } from "./middlewares/appCheck.middleware.js";
import { errorHandler, notFoundMiddleware } from "./middlewares/errorHandler.middleware.js";
import { requestLogger } from "./middlewares/requestLogger.middleware.js";
import { sendData } from "./utils/apiResponse.js";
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
    credentials: true
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(requestLogger);
app.use(appCheckMiddleware);

app.get("/health", (_req, res) => {
  sendData(res, { ok: true, service: "iar-sih-backend", port: env.PORT });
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
