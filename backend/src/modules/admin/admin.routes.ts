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
  agentLocksCollection,
  announcementsCollection,
  normalizeEmail,
  notificationsCollection,
  problemStatementsCollection,
  teamCodesCollection,
  teamNamesCollection,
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
  publicProblemStatement,
  publicTeam
} from "../../utils/serializers.js";
import { emitOpenworldUpdate, pushLiveBundle, pushSquadToTeam } from "../../realtime/broadcast.js";
import { invalidateSquadCache } from "../../realtime/snapshots.js";
import { invalidateUsers } from "../../cache/authCache.js";
import { invalidateAnnouncements, invalidateDirectoryCaches } from "../../cache/listCache.js";
import { releaseTeamName } from "../../utils/teamNames.js";
import type { AnnouncementDoc, ProblemStatementDoc, TeamDoc, UserDoc } from "../../types/models.js";
import {
  adminProblemStatementIdParamsSchema,
  adminTeamIdParamsSchema,
  adminTeamParamsSchema,
  adminTeamsQuerySchema,
  adminUserEmailParamsSchema,
  adminUsersQuerySchema,
  announcementSchema,
  problemStatementSchema,
  updateTeamScoreSchema,
  updateTeamStatusSchema
} from "./admin.validation.js";

export const adminRouter = Router();

adminRouter.use(authMiddleware, requireUser, requireRole("ADMIN"));

function filterByState(team: TeamDoc, state?: TeamState) {
  return state ? deriveTeamState(team) === state : true;
}

function bustDirectory() {
  invalidateDirectoryCaches();
  emitOpenworldUpdate();
}

/** Destroy a team inside an open transaction (team already loaded). */
function destroyTeamInTx(
  tx: FirebaseFirestore.Transaction,
  team: TeamDoc,
  memberSnaps: FirebaseFirestore.DocumentSnapshot[],
  pendingRequests: FirebaseFirestore.QuerySnapshot,
  now: FirebaseFirestore.FieldValue,
  opts: { notifyDeleted: boolean; skipUserEmail?: string }
) {
  const teamRef = teamsCollection.doc(team.id);
  const codeRef = teamCodesCollection.doc(team.teamCode);

  tx.delete(teamRef);
  tx.delete(codeRef);
  releaseTeamName(tx, team.name);

  memberSnaps.forEach((memberSnap) => {
    const member = userFromSnap(memberSnap);
    if (!member) return;
    if (opts.skipUserEmail && member.email === opts.skipUserEmail) return;
    tx.update(memberSnap.ref, {
      role: "INDIVIDUAL",
      teamId: null,
      updatedAt: now
    });
    if (opts.notifyDeleted) {
      tx.create(notificationsCollection.doc(), {
        toEmail: member.email,
        type: "TEAM_DELETED",
        payload: {
          teamId: team.id,
          teamName: team.name
        },
        read: false,
        createdAt: now
      });
    }
  });

  pendingRequests.docs.forEach((requestSnap) => {
    tx.update(requestSnap.ref, {
      status: "CANCELLED",
      updatedAt: now
    });
  });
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
        feedback =
          req.body.status === "REJECTED" ? String(req.body.feedback || "").trim() || null : null;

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
            feedback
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
        if (deriveTeamState(team) !== "APPROVED") {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "Only approved teams can receive scores.");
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

        destroyTeamInTx(tx, team, memberSnaps, pendingRequests, now, { notifyDeleted: true });
      });

      sendData(res, { id: teamId, name: deletedTeamName, deleted: true });
      invalidateUsers(notifyEmails);
      invalidateSquadCache(notifyEmails, [teamId]);
      bustDirectory();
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

adminRouter.delete(
  "/admin/users/:email",
  validate({ params: adminUserEmailParamsSchema }),
  async (req, res, next) => {
    try {
      const targetEmail = normalizeEmail(String(req.params.email));
      const actor = req.currentUser!;
      if (targetEmail === actor.email) {
        throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "You cannot delete your own admin account.");
      }

      let notifyEmails: string[] = [targetEmail];
      let destroyedTeamId: string | null = null;

      await firestore.runTransaction(async (tx) => {
        const userRef = usersCollection.doc(targetEmail);
        const lockRef = agentLocksCollection.doc(targetEmail);
        const user = userFromSnap(await tx.get(userRef));
        if (!user) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "User was not found.");
        }
        if (user.role === "ADMIN") {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "Admin accounts cannot be deleted.");
        }

        const now = FieldValue.serverTimestamp();

        // ALL reads first (Firestore transaction rule)
        let team: TeamDoc | null = null;
        let memberSnaps: FirebaseFirestore.DocumentSnapshot[] = [];
        let pendingRequests: FirebaseFirestore.QuerySnapshot | null = null;
        const pendingFromUser = await tx.get(
          teamRequestsCollection.where("fromEmail", "==", targetEmail).where("status", "==", "PENDING")
        );

        if (user.teamId) {
          const teamRef = teamsCollection.doc(user.teamId);
          team = teamFromSnap(await tx.get(teamRef));
          if (team) {
            if (team.leaderEmail === targetEmail || user.role === "LEADER") {
              destroyedTeamId = team.id;
              notifyEmails = [...new Set([...team.memberEmails, team.leaderEmail])];
              const memberRefs = team.memberEmails.map((email) => usersCollection.doc(email));
              memberSnaps = await Promise.all(memberRefs.map((ref) => tx.get(ref)));
              pendingRequests = await tx.get(
                teamRequestsCollection.where("teamId", "==", team.id).where("status", "==", "PENDING")
              );
              pendingRequests.docs.forEach((requestSnap) => {
                const fromEmail = String(requestSnap.data()?.fromEmail || "").toLowerCase();
                if (fromEmail) notifyEmails.push(fromEmail);
              });
            }
          }
        }

        // Writes after all reads
        if (team) {
          if (destroyedTeamId && pendingRequests) {
            destroyTeamInTx(tx, team, memberSnaps, pendingRequests, now, {
              notifyDeleted: true,
              skipUserEmail: targetEmail
            });
          } else if (team.leaderEmail !== targetEmail && user.role !== "LEADER") {
            const teamRef = teamsCollection.doc(team.id);
            const nextEmails = team.memberEmails.filter((e) => e !== targetEmail);
            const nextSummaries = (team.memberSummaries || []).filter((m) => m.email !== targetEmail);
            tx.update(teamRef, {
              memberEmails: nextEmails,
              memberSummaries: nextSummaries,
              memberCount: nextEmails.length,
              updatedAt: now
            });
            notifyEmails.push(team.leaderEmail, ...nextEmails);
          }
        }

        pendingFromUser.docs.forEach((snap) => {
          tx.update(snap.ref, { status: "CANCELLED", updatedAt: now });
        });

        tx.delete(userRef);
        tx.delete(lockRef);
      });

      notifyEmails = [...new Set(notifyEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
      invalidateUsers(notifyEmails);
      if (destroyedTeamId) invalidateSquadCache(notifyEmails, [destroyedTeamId]);
      else invalidateSquadCache(notifyEmails);
      bustDirectory();
      void pushLiveBundle(notifyEmails.filter((e) => e !== targetEmail));
      sendData(res, { email: targetEmail, deleted: true });
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.post("/admin/announcements", validate({ body: announcementSchema }), async (req, res, next) => {
  try {
    const sendEmail = Boolean(req.body.sendEmail);
    const ref = announcementsCollection.doc();
    const now = FieldValue.serverTimestamp();
    const title = req.body.title;
    const body = req.body.body;
    const postedByEmail = req.currentUser!.email;

    await ref.create({
      id: ref.id,
      title,
      body,
      sendEmail,
      emailSentAt: null,
      postedByEmail,
      createdAt: now
    });

    const usersSnap = await usersCollection.get();
    const students = usersSnap.docs
      .map(userFromSnap)
      .filter((user): user is UserDoc => user != null && user.role !== "ADMIN");

    const batchSize = 400;
    for (let i = 0; i < students.length; i += batchSize) {
      const chunk = students.slice(i, i + batchSize);
      const batch = firestore.batch();
      chunk.forEach((user) => {
        const notifRef = notificationsCollection.doc();
        batch.set(notifRef, {
          toEmail: user.email,
          type: "ANNOUNCEMENT",
          payload: {
            announcementId: ref.id,
            title,
            body
          },
          read: false,
          createdAt: now
        });
      });
      await batch.commit();
    }

    if (sendEmail) {
      const emails = students.map((user) => user.email);
      await emailAnnouncement(emails, title, body);
      await ref.update({ emailSentAt: FieldValue.serverTimestamp() });
    }

    invalidateAnnouncements();
    const notifyEmails = students.map((u) => u.email);
    void pushLiveBundle(notifyEmails);

    const payload = publicAnnouncement({
      id: ref.id,
      title,
      body,
      sendEmail,
      emailSentAt: null,
      postedByEmail,
      createdAt: new Date()
    } as AnnouncementDoc);
    sendData(res, payload, 201);
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/problem-statements", async (_req, res, next) => {
  try {
    const snapshot = await problemStatementsCollection.orderBy("createdAt", "desc").get();
    const items = snapshot.docs.map((doc) =>
      publicProblemStatement({ id: doc.id, ...(doc.data() as Omit<ProblemStatementDoc, "id">) })
    );
    sendData(res, items);
  } catch (error) {
    next(error);
  }
});

adminRouter.post(
  "/admin/problem-statements",
  validate({ body: problemStatementSchema }),
  async (req, res, next) => {
    try {
      const ref = problemStatementsCollection.doc();
      const now = FieldValue.serverTimestamp();
      const doc: Omit<ProblemStatementDoc, "createdAt"> & { createdAt: FirebaseFirestore.FieldValue } = {
        id: ref.id,
        title: req.body.title,
        description: req.body.description,
        postedByEmail: req.currentUser!.email,
        createdAt: now
      };
      await ref.create(doc);

      sendData(
        res,
        publicProblemStatement({
          id: ref.id,
          title: req.body.title,
          description: req.body.description,
          postedByEmail: req.currentUser!.email,
          createdAt: new Date()
        }),
        201
      );
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.delete(
  "/admin/problem-statements/:id",
  validate({ params: adminProblemStatementIdParamsSchema }),
  async (req, res, next) => {
    try {
      const { id } = req.params as { id: string };
      const ref = problemStatementsCollection.doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Problem statement was not found.");
      }
      await ref.delete();
      sendData(res, { id, deleted: true });
    } catch (error) {
      next(error);
    }
  }
);
