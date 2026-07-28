import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { ERROR_CODES, type Role, type TeamState } from "../../config/constants.js";
import { firestore } from "../../config/firestore.js";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { HttpError } from "../../utils/httpError.js";
import { emailAnnouncement, emailTeamStatusChange } from "../../services/emailService.js";
import {
  announcementsCollection,
  notificationsCollection,
  teamCodesCollection,
  teamRequestsCollection,
  teamsCollection,
  usersCollection
} from "../../utils/firestoreRefs.js";
import { hydrateTeam, teamFromSnap, userFromSnap } from "../../utils/firestoreLoaders.js";
import {
  deriveTeamState,
  normalizeTeamScore,
  publicAdminUser,
  publicAnnouncement,
  publicIndividual,
  publicTeam
} from "../../utils/serializers.js";
import { pushLiveBundle, pushSquadToTeam } from "../../realtime/broadcast.js";
import { invalidateUsers } from "../../cache/authCache.js";
import { invalidateAnnouncements, invalidateDirectoryCaches } from "../../cache/listCache.js";
import type { AnnouncementDoc, TeamDoc, UserDoc } from "../../types/models.js";
import {
  adminTeamIdParamsSchema,
  adminTeamParamsSchema,
  adminTeamsQuerySchema,
  adminUsersQuerySchema,
  announcementSchema,
  updateTeamScoreSchema,
  updateTeamStatusSchema
} from "./admin.validation.js";

export const adminRouter = Router();

adminRouter.use(authMiddleware, requireUser, requireRole("ADMIN"));

function filterByState(team: TeamDoc, state?: TeamState) {
  return state ? deriveTeamState(team) === state : true;
}

adminRouter.get("/admin/teams", validate({ query: adminTeamsQuerySchema }), async (req, res, next) => {
  try {
    const query = req.query as unknown as { state?: TeamState; status?: TeamState };
    const requestedState = query.state ?? query.status;
    const snapshot = await teamsCollection.get();
    const teams = snapshot.docs
      .map(teamFromSnap)
      .filter((team): team is TeamDoc => Boolean(team))
      .filter((team) => filterByState(team, requestedState));
    const hydrated = await Promise.all(teams.map((team) => hydrateTeam(team)));

    sendData(
      res,
      hydrated
        .sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name))
        .map(publicTeam)
    );
  } catch (error) {
    next(error);
  }
});

adminRouter.patch(
  "/admin/teams/:id/status",
  validate({ params: adminTeamParamsSchema, body: updateTeamStatusSchema }),
  async (req, res, next) => {
    try {
      const { id } = req.params as { id: string };
      let leaderEmail: string | null = null;
      let teamName: string | null = null;
      let reviewedStatus: "APPROVED" | "REJECTED" | null = null;
      let feedback: string | null = null;

      await firestore.runTransaction(async (tx) => {
        const teamRef = teamsCollection.doc(id);
        const team = teamFromSnap(await tx.get(teamRef));

        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }

        if (!team.submittedAt || team.status) {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "Only pending submitted teams can be reviewed.");
        }

        leaderEmail = team.leaderEmail;
        teamName = team.name;
        reviewedStatus = req.body.status;
        feedback = req.body.status === "REJECTED" ? req.body.feedback ?? null : null;

        const now = FieldValue.serverTimestamp();
        tx.update(teamRef, {
          status: req.body.status,
          feedback,
          reviewedAt: now,
          updatedAt: now
        });

        tx.create(notificationsCollection.doc(), {
          toEmail: team.leaderEmail,
          type: "TEAM_STATUS",
          payload: {
            teamId: team.id,
            teamName: team.name,
            status: req.body.status,
            feedback: req.body.feedback ?? null
          },
          read: false,
          createdAt: now
        });
      });

      if (reviewedStatus === "APPROVED" && leaderEmail && teamName) {
        void emailTeamStatusChange(leaderEmail, "APPROVED", teamName).catch(() => undefined);
      }

      const updated = await hydrateTeam(teamFromSnap(await teamsCollection.doc(id).get())!);
      sendData(res, publicTeam(updated));
      invalidateDirectoryCaches();
      void pushSquadToTeam(id, [], updated);
      void pushLiveBundle([updated.leaderEmail, ...updated.memberEmails]);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.patch(
  "/admin/teams/:id/score",
  validate({ params: adminTeamParamsSchema, body: updateTeamScoreSchema }),
  async (req, res, next) => {
    try {
      const { id } = req.params as { id: string };
      const score = normalizeTeamScore(req.body.score);
      let known: TeamDoc | null = null;

      await firestore.runTransaction(async (tx) => {
        const teamRef = teamsCollection.doc(id);
        const team = teamFromSnap(await tx.get(teamRef));
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }

        tx.update(teamRef, {
          score,
          updatedAt: FieldValue.serverTimestamp()
        });
        known = { ...team, score };
      });

      const updated = await hydrateTeam(known!);
      sendData(res, publicTeam(updated));
      invalidateDirectoryCaches();
      void pushSquadToTeam(id, [], known);
      void pushLiveBundle([updated.leaderEmail, ...updated.memberEmails]);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.delete(
  "/admin/teams/:teamId",
  validate({ params: adminTeamIdParamsSchema }),
  async (req, res, next) => {
    try {
      const { teamId } = req.params as { teamId: string };
      let deletedTeamName = "";
      let notifyEmails: string[] = [];

      await firestore.runTransaction(async (tx) => {
        const teamRef = teamsCollection.doc(teamId);
        const team = teamFromSnap(await tx.get(teamRef));
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }

        deletedTeamName = team.name;
        notifyEmails = [...new Set([...team.memberEmails, team.leaderEmail])];
        const codeRef = teamCodesCollection.doc(team.teamCode);
        const memberRefs = team.memberEmails.map((email) => usersCollection.doc(email));
        const memberSnaps = await Promise.all(memberRefs.map((ref) => tx.get(ref)));
        const pendingRequests = await tx.get(
          teamRequestsCollection.where("teamId", "==", teamId).where("status", "==", "PENDING")
        );
        const now = FieldValue.serverTimestamp();

        pendingRequests.docs.forEach((requestSnap) => {
          const fromEmail = String(requestSnap.data()?.fromEmail || "").toLowerCase();
          if (fromEmail) notifyEmails.push(fromEmail);
        });

        tx.delete(teamRef);
        tx.delete(codeRef);

        memberSnaps.forEach((memberSnap) => {
          const member = userFromSnap(memberSnap);
          if (!member) return;
          tx.update(memberSnap.ref, {
            role: "INDIVIDUAL",
            teamId: null,
            updatedAt: now
          });
          tx.create(notificationsCollection.doc(), {
            toEmail: member.email,
            type: "TEAM_DELETED",
            payload: {
              teamId,
              teamName: team.name
            },
            read: false,
            createdAt: now
          });
        });

        pendingRequests.docs.forEach((requestSnap) => {
          tx.update(requestSnap.ref, {
            status: "CANCELLED",
            updatedAt: now
          });
        });
      });

      sendData(res, { id: teamId, name: deletedTeamName, deleted: true });
      invalidateUsers(notifyEmails);
      invalidateDirectoryCaches();
      void pushLiveBundle(notifyEmails);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.get("/admin/users", validate({ query: adminUsersQuerySchema }), async (req, res, next) => {
  try {
    const query = req.query as unknown as { role?: Role; q?: string };
    const snapshot = await usersCollection.get();
    let users = snapshot.docs
      .map(userFromSnap)
      .filter((user): user is UserDoc => Boolean(user));

    if (query.role) {
      users = users.filter((user) => user.role === query.role);
    }

    if (query.q) {
      const needle = query.q.trim().toLowerCase();
      users = users.filter(
        (user) =>
          user.name.toLowerCase().includes(needle) ||
          user.email.toLowerCase().includes(needle) ||
          (user.branch || user.dept || "").toLowerCase().includes(needle)
      );
    }

    const teamsSnap = await teamsCollection.get();
    const teamById = new Map(
      teamsSnap.docs.map((doc) => {
        const team = teamFromSnap(doc);
        return [doc.id, team] as const;
      })
    );

    sendData(
      res,
      users
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((user) => {
          const team = user.teamId ? teamById.get(user.teamId) : null;
          return {
            ...publicAdminUser(user),
            teamCode: team?.teamCode ?? null,
            teamName: team?.name ?? null
          };
        })
    );
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/individuals", async (_req, res, next) => {
  try {
    const snapshot = await usersCollection.where("role", "==", "INDIVIDUAL").where("teamId", "==", null).get();
    const users = snapshot.docs.map(userFromSnap).filter((user) => Boolean(user));

    sendData(res, users.map((user) => publicIndividual(user!)));
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/admin/announcements", validate({ body: announcementSchema }), async (req, res, next) => {
  try {
    const sendEmail = Boolean(req.body.sendEmail);
    const ref = announcementsCollection.doc();
    const now = FieldValue.serverTimestamp();

    await ref.create({
      id: ref.id,
      title: req.body.title,
      body: req.body.body,
      sendEmail,
      emailSentAt: null,
      postedByEmail: req.currentUser!.email,
      createdAt: now
    });

    if (sendEmail) {
      const usersSnap = await usersCollection.get();
      const emails = usersSnap.docs
        .map(userFromSnap)
        .filter((user): user is UserDoc => Boolean(user))
        .map((user) => user.email);
      await emailAnnouncement(emails, req.body.title, req.body.body);
      await ref.update({ emailSentAt: FieldValue.serverTimestamp() });
    }

    invalidateAnnouncements();
    const payload = publicAnnouncement({
      id: ref.id,
      title: req.body.title,
      body: req.body.body,
      sendEmail,
      emailSentAt: null,
      postedByEmail: req.currentUser!.email,
      createdAt: new Date()
    });
    sendData(res, payload, 201);
  } catch (error) {
    next(error);
  }
});
