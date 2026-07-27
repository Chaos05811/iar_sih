import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { appCheckMiddleware } from "./middlewares/appCheck.middleware.js";
import { errorHandler, notFoundMiddleware } from "./middlewares/errorHandler.middleware.js";
import { sendData } from "./utils/apiResponse.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { announcementsRouter } from "./modules/announcements/announcements.routes.js";
import { openworldRouter } from "./modules/openworld/openworld.routes.js";
import { profileRouter } from "./modules/profile/profile.routes.js";
import { teamsRouter } from "./modules/teams/teams.routes.js";

export const app = express();

app.use(helmet());
app.use(
  cors({
    origin: env.FRONTEND_ORIGIN,
    credentials: true
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(appCheckMiddleware);

app.get("/health", (_req, res) => {
  sendData(res, { ok: true, service: "iar-sih-backend" });
});

app.use(profileRouter);
app.use(teamsRouter);
app.use(openworldRouter);
app.use(announcementsRouter);
app.use(adminRouter);

app.use(notFoundMiddleware);
app.use(errorHandler);
