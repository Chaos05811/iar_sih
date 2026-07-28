import { Router } from "express";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { readRateLimit } from "../../middlewares/rateLimit.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { announcementsCollection } from "../../utils/firestoreRefs.js";
import { publicAnnouncement } from "../../utils/serializers.js";
import type { AnnouncementDoc } from "../../types/models.js";
import { getCachedAnnouncements, setCachedAnnouncements } from "../../cache/listCache.js";

export const announcementsRouter = Router();

announcementsRouter.get("/announcements", authMiddleware, requireUser, readRateLimit, async (_req, res, next) => {
  try {
    const cached = getCachedAnnouncements<ReturnType<typeof publicAnnouncement>[]>();
    if (cached) {
      sendData(res, cached);
      return;
    }

    const snapshot = await announcementsCollection.orderBy("createdAt", "desc").get();
    const announcements = snapshot.docs.map((doc) =>
      publicAnnouncement({ id: doc.id, ...(doc.data() as Omit<AnnouncementDoc, "id">) })
    );
    setCachedAnnouncements(announcements);
    sendData(res, announcements);
  } catch (error) {
    next(error);
  }
});
