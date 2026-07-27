import { Router } from "express";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { announcementsCollection } from "../../utils/firestoreRefs.js";
import { publicAnnouncement } from "../../utils/serializers.js";
import type { AnnouncementDoc } from "../../types/models.js";

export const announcementsRouter = Router();

announcementsRouter.get("/announcements", authMiddleware, requireUser, async (_req, res, next) => {
  try {
    const snapshot = await announcementsCollection.orderBy("createdAt", "desc").get();
    const announcements = snapshot.docs.map((doc) =>
      publicAnnouncement({ id: doc.id, ...(doc.data() as Omit<AnnouncementDoc, "id">) })
    );

    sendData(res, announcements);
  } catch (error) {
    next(error);
  }
});
