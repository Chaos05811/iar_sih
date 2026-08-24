import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { ERROR_CODES, type Role, type TeamState } from "../../config/constants.js";
import { firestore } from "../../config/firestore.js";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { sendData } from "../../utils/apiResponse.js";
import { HttpError } from "../../utils/httpError.js";
import { readAppSettings, writeAppSettings } from "../../utils/appSettings.js";
import { getSystemStatusSnapshot } from "../../metrics/systemMetrics.js";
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
  themesCollection,
  judgePanelsCollection,
  usersCollection
} from "../../utils/firestoreRefs.js";
import { hydrateTeam, teamFromSnap, userFromSnap } from "../../utils/firestoreLoaders.js";
import {
  deriveTeamState,
  normalizeTeamScore,
  publicAdminUser,
  publicAnnouncement,
  publicIndividual,
  publicJudgePanel,
  publicProblemStatement,
  publicTeam,
  publicTeamLight,
  publicTheme,
  sumJudgeScores
} from "../../utils/serializers.js";
import { emitOpenworldUpdate, pushLiveBundle, pushSquadToTeam } from "../../realtime/broadcast.js";
import { invalidateSquadCache, seedTeamCache } from "../../realtime/snapshots.js";
import { invalidateUsers } from "../../cache/authCache.js";
import { revokeAndDeleteAuthUser } from "../../utils/firebaseAuthUsers.js";
import {
  beginAdminProblemStatementsFill,
  beginAdminTeamsFill,
  beginAdminUsersFill,
  getCachedAdminProblemStatements,
  getCachedAdminTeams,
  getCachedAdminUsers,
  invalidateAnnouncements,
  invalidateDirectoryCaches,
  invalidateDirectoryTeamCaches,
  invalidateProblemStatements,
  setCachedAdminProblemStatementsIfCurrent,
  setCachedAdminTeamsIfCurrent,
  setCachedAdminUsersIfCurrent
} from "../../cache/listCache.js";
import { releaseTeamName } from "../../utils/teamNames.js";
import {
  createPresentationDownloadUrl,
  getPresentationObject,
  presentationExportFileName
} from "../../utils/storage.js";
import {
  clearTeamChallengeSubmission,
  clearTeamsWithProblemStatement
} from "../../utils/teamChallenge.js";
import {
  allocateProblemStatementCode,
  assertPsCodeAvailable,
  ensureProblemStatementCodes
} from "../../utils/problemStatementCodes.js";
import type { AnnouncementDoc, JudgePanelDoc, ProblemStatementDoc, TeamDoc, ThemeDoc, UserDoc } from "../../types/models.js";
import {
  adminJudgePanelIdParamsSchema,
  adminProblemStatementIdParamsSchema,
  adminRemoveMemberParamsSchema,
  adminTeamIdParamsSchema,
  adminTeamParamsSchema,
  adminTeamsQuerySchema,
  adminThemeIdParamsSchema,
  adminUserEmailParamsSchema,
  adminUsersQuerySchema,
  announcementSchema,
  assignTeamJudgePanelSchema,
  createJudgePanelSchema,
  problemStatementSchema,
  publishDraftsSchema,
  themeSchema,
  updateJudgePanelSchema,
  updateTeamJudgeScoresSchema,
  updateTeamScoreSchema,
  updateTeamStatusSchema,
  updateTeamWinnerSchema,
  updateAppSettingsSchema
} from "./admin.validation.js";
import { randomUUID } from "crypto";
import { createRequire } from "node:module";
import { Readable } from "node:stream";

type ZipArchive = {
  on(event: "error", cb: (error: Error) => void): void;
  pipe(res: NodeJS.WritableStream): void;
  append(stream: NodeJS.ReadableStream, opts: { name: string }): void;
  finalize(): Promise<void>;
};

const archiver = createRequire(import.meta.url)("archiver") as (
  format: "zip",
  options?: { zlib?: { level: number } }
) => ZipArchive;

export const adminRouter = Router();

/** Don't run ADMIN checks on student/API paths that fall through this router. */
adminRouter.use((req, _res, next) => {
  if (req.path.startsWith("/admin")) {
    next();
    return;
  }
  next("router");
});

adminRouter.use(authMiddleware, requireUser, requireRole("ADMIN"));

adminRouter.get("/admin/system-status", async (_req, res, next) => {
  try {
    sendData(res, await getSystemStatusSnapshot());
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/settings", async (_req, res, next) => {
  try {
    sendData(res, await readAppSettings());
  } catch (error) {
    next(error);
  }
});

adminRouter.patch(
  "/admin/settings",
  validate({ body: updateAppSettingsSchema }),
  async (req, res, next) => {
    try {
      const settings = await writeAppSettings({
        resultsDeclared: Boolean(req.body.resultsDeclared)
      });
      invalidateDirectoryTeamCaches();
      sendData(res, settings);
    } catch (error) {
      next(error);
    }
  }
);

function filterByState(team: { state?: TeamState } | TeamDoc, state?: TeamState) {
  if (!state) return true;
  const derived =
    "state" in team && team.state
      ? team.state
      : deriveTeamState(team as TeamDoc);
  return derived === state;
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

    const cached = getCachedAdminTeams<ReturnType<typeof publicTeamLight>[]>();
    if (cached) {
      sendData(
        res,
        cached
          .filter((team) => filterByState(team, requestedState))
          .sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name))
      );
      return;
    }

    const epoch = beginAdminTeamsFill();
    const snapshot = await teamsCollection.get();
    const all = snapshot.docs
      .map(teamFromSnap)
      .filter((team): team is TeamDoc => Boolean(team))
      .map(publicTeamLight)
      .sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name));

    setCachedAdminTeamsIfCurrent(epoch, all);

    sendData(
      res,
      all.filter((team) => filterByState(team, requestedState))
    );
  } catch (error) {
    next(error);
  }
});

adminRouter.get(
  "/admin/teams/:id",
  validate({ params: adminTeamParamsSchema }),
  async (req, res, next) => {
    try {
      const { id } = req.params as { id: string };
      const team = teamFromSnap(await teamsCollection.doc(id).get());
      if (!team) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
      }
      const hydrated = await hydrateTeam(team);
      sendData(res, publicTeam(hydrated));
    } catch (error) {
      next(error);
    }
  }
);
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

      invalidateDirectoryTeamCaches();
      const updated = await hydrateTeam(teamFromSnap(await teamsCollection.doc(id).get())!);
      sendData(res, publicTeam(updated));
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

      invalidateDirectoryTeamCaches();
      const updated = await hydrateTeam(known!);
      sendData(res, publicTeam(updated));
      void pushSquadToTeam(id, [], known);
      void pushLiveBundle([updated.leaderEmail, ...updated.memberEmails]);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.patch(
  "/admin/teams/:id/judge-panel",
  validate({ params: adminTeamParamsSchema, body: assignTeamJudgePanelSchema }),
  async (req, res, next) => {
    try {
      const { id } = req.params as { id: string };
      const judgePanelId =
        req.body.judgePanelId == null ? null : String(req.body.judgePanelId).trim() || null;

      if (judgePanelId) {
        const panelSnap = await judgePanelsCollection.doc(judgePanelId).get();
        if (!panelSnap.exists) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Judge panel was not found.");
        }
      }

      let known: TeamDoc | null = null;
      await firestore.runTransaction(async (tx) => {
        const teamRef = teamsCollection.doc(id);
        const team = teamFromSnap(await tx.get(teamRef));
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }
        if (deriveTeamState(team) !== "APPROVED") {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "Only approved teams can be assigned a judge panel.");
        }

        tx.update(teamRef, {
          judgePanelId,
          judgeScores: [],
          score: 0,
          updatedAt: FieldValue.serverTimestamp()
        });
        known = { ...team, judgePanelId, judgeScores: [], score: 0 };
      });

      invalidateDirectoryTeamCaches();
      const updated = await hydrateTeam(known!);
      sendData(res, publicTeam(updated));
      void pushSquadToTeam(id, [], known);
      void pushLiveBundle([updated.leaderEmail, ...updated.memberEmails]);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.patch(
  "/admin/teams/:id/judge-scores",
  validate({ params: adminTeamParamsSchema, body: updateTeamJudgeScoresSchema }),
  async (req, res, next) => {
    try {
      const { id } = req.params as { id: string };
      const incoming = req.body.scores as Array<{ judgeId: string; value: number }>;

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
        if (!team.judgePanelId) {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "Assign a judge panel before saving scores.");
        }

        const panelSnap = await tx.get(judgePanelsCollection.doc(team.judgePanelId));
        if (!panelSnap.exists) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Assigned judge panel was not found.");
        }
        const panel = { id: panelSnap.id, ...(panelSnap.data() as Omit<JudgePanelDoc, "id">) };
        const judgeIds = new Set((panel.judges || []).map((j) => j.id));
        if (!judgeIds.size) {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "This judge panel has no members.");
        }

        const byId = new Map<string, number>();
        for (const row of incoming) {
          if (!judgeIds.has(row.judgeId)) {
            throw new HttpError(400, ERROR_CODES.BAD_REQUEST, `Unknown judge id: ${row.judgeId}`);
          }
          byId.set(row.judgeId, Math.max(0, Math.min(25, Math.floor(row.value))));
        }
        for (const judgeId of judgeIds) {
          if (!byId.has(judgeId)) {
            throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "Scores are required for every judge on the panel.");
          }
        }

        const judgeScores = Array.from(judgeIds).map((judgeId) => ({
          judgeId,
          value: byId.get(judgeId)!
        }));
        const score = sumJudgeScores(judgeScores);

        tx.update(teamRef, {
          judgeScores,
          score,
          updatedAt: FieldValue.serverTimestamp()
        });
        known = { ...team, judgeScores, score };
      });

      invalidateDirectoryTeamCaches();
      const updated = await hydrateTeam(known!);
      sendData(res, publicTeam(updated));
      void pushSquadToTeam(id, [], known);
      void pushLiveBundle([updated.leaderEmail, ...updated.memberEmails]);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.get("/admin/judge-panels", async (_req, res, next) => {
  try {
    const snapshot = await judgePanelsCollection.orderBy("serialNumber", "asc").get();
    const items = snapshot.docs.map((doc) =>
      publicJudgePanel({ id: doc.id, ...(doc.data() as Omit<JudgePanelDoc, "id">) })
    );
    sendData(res, items);
  } catch (error) {
    next(error);
  }
});

adminRouter.post(
  "/admin/judge-panels",
  validate({ body: createJudgePanelSchema }),
  async (req, res, next) => {
    try {
      const names = (req.body.judges as Array<{ name: string }>).map((j) => String(j.name).trim());
      const latest = await judgePanelsCollection.orderBy("serialNumber", "desc").limit(1).get();
      const serialNumber = latest.empty
        ? 1
        : Number((latest.docs[0].data() as { serialNumber?: number }).serialNumber || 0) + 1;

      const ref = judgePanelsCollection.doc();
      const now = FieldValue.serverTimestamp();
      const judges = names.map((name, order) => ({
        id: randomUUID(),
        name,
        order
      }));
      await ref.create({
        id: ref.id,
        serialNumber,
        judges,
        postedByEmail: req.currentUser!.email,
        createdAt: now,
        updatedAt: now
      });

      sendData(
        res,
        publicJudgePanel({
          id: ref.id,
          serialNumber,
          judges,
          postedByEmail: req.currentUser!.email,
          createdAt: new Date(),
          updatedAt: new Date()
        }),
        201
      );
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.patch(
  "/admin/judge-panels/:id",
  validate({ params: adminJudgePanelIdParamsSchema, body: updateJudgePanelSchema }),
  async (req, res, next) => {
    try {
      const { id } = req.params as { id: string };
      const ref = judgePanelsCollection.doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Judge panel was not found.");
      }
      const existing = snap.data() as Omit<JudgePanelDoc, "id">;
      const incoming = req.body.judges as Array<{ id?: string; name: string }>;
      const existingById = new Map((existing.judges || []).map((j) => [j.id, j]));

      const judges = incoming.map((row, order) => {
        const name = String(row.name).trim();
        const idKeep =
          row.id && existingById.has(row.id) ? row.id : randomUUID();
        return { id: idKeep, name, order };
      });

      await ref.update({
        judges,
        updatedAt: FieldValue.serverTimestamp()
      });

      // Drop score entries for removed judges; keep panel assignment.
      const keepIds = new Set(judges.map((j) => j.id));
      const teamsSnap = await teamsCollection.where("judgePanelId", "==", id).get();
      for (const teamDoc of teamsSnap.docs) {
        const team = teamDoc.data() as TeamDoc;
        const prev = Array.isArray(team.judgeScores) ? team.judgeScores : [];
        const nextScores = prev.filter((s) => keepIds.has(s.judgeId));
        const changed =
          nextScores.length !== prev.length ||
          nextScores.some((s, i) => s.judgeId !== prev[i]?.judgeId);
        if (changed) {
          await teamDoc.ref.update({
            judgeScores: nextScores,
            score: sumJudgeScores(nextScores),
            updatedAt: FieldValue.serverTimestamp()
          });
        }
      }
      if (!teamsSnap.empty) invalidateDirectoryTeamCaches();

      sendData(
        res,
        publicJudgePanel({
          id,
          serialNumber: existing.serialNumber,
          judges,
          postedByEmail: existing.postedByEmail,
          createdAt: existing.createdAt,
          updatedAt: new Date()
        })
      );
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.delete(
  "/admin/judge-panels/:id",
  validate({ params: adminJudgePanelIdParamsSchema }),
  async (req, res, next) => {
    try {
      const { id } = req.params as { id: string };
      const ref = judgePanelsCollection.doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Judge panel was not found.");
      }

      const teamsSnap = await teamsCollection.where("judgePanelId", "==", id).get();
      for (const teamDoc of teamsSnap.docs) {
        await teamDoc.ref.update({
          judgePanelId: null,
          judgeScores: [],
          score: 0,
          updatedAt: FieldValue.serverTimestamp()
        });
      }
      await ref.delete();
      if (!teamsSnap.empty) invalidateDirectoryTeamCaches();

      sendData(res, { id, deleted: true, teamsCleared: teamsSnap.size });
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.patch(
  "/admin/teams/:id/winner",
  validate({ params: adminTeamParamsSchema, body: updateTeamWinnerSchema }),
  async (req, res, next) => {
    try {
      const { id } = req.params as { id: string };
      const isWinner = Boolean(req.body.isWinner);
      let known: TeamDoc | null = null;

      await firestore.runTransaction(async (tx) => {
        const teamRef = teamsCollection.doc(id);
        const team = teamFromSnap(await tx.get(teamRef));
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }
        if (deriveTeamState(team) !== "APPROVED") {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "Only approved teams can be declared winners.");
        }

        const now = FieldValue.serverTimestamp();

        if (isWinner) {
          // Single podium winner — clear any other declared winners first
          const othersSnap = await tx.get(teamsCollection.where("isWinner", "==", true));
          othersSnap.docs.forEach((docSnap) => {
            if (docSnap.id === id) return;
            tx.update(docSnap.ref, { isWinner: false, updatedAt: now });
          });
        }

        tx.update(teamRef, {
          isWinner,
          updatedAt: now
        });
        known = { ...team, isWinner };
      });

      invalidateDirectoryTeamCaches();
      const updated = await hydrateTeam(known!);
      sendData(res, publicTeam(updated));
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

      bustDirectory();
      sendData(res, { id: teamId, name: deletedTeamName, deleted: true });
      invalidateUsers(notifyEmails);
      invalidateSquadCache(notifyEmails, [teamId]);
      void pushLiveBundle(notifyEmails);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Remove one member from a team (does not delete their account).
 * Always resets the team to DRAFT so the leader can refill and re-submit.
 */
adminRouter.post(
  "/admin/teams/:teamId/members/:memberEmail/remove",
  validate({ params: adminRemoveMemberParamsSchema }),
  async (req, res, next) => {
    try {
      const { teamId, memberEmail } = req.params as { teamId: string; memberEmail: string };
      const targetEmail = normalizeEmail(memberEmail);
      const bag: { team: TeamDoc | null } = { team: null };

      await firestore.runTransaction(async (tx) => {
        const teamRef = teamsCollection.doc(teamId);
        const memberRef = usersCollection.doc(targetEmail);
        const [teamSnap, memberSnap] = await Promise.all([tx.get(teamRef), tx.get(memberRef)]);
        const team = teamFromSnap(teamSnap);
        const member = userFromSnap(memberSnap);

        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }
        if (targetEmail === team.leaderEmail) {
          throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "Cannot remove the team leader. Delete the team instead.");
        }
        if (!team.memberEmails.includes(targetEmail)) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "That user is not on this team.");
        }
        if (!member || member.teamId !== teamId) {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "Member is not currently on this team.");
        }

        const wasApproved = team.status === "APPROVED";
        const nextEmails = team.memberEmails.filter((e) => e !== targetEmail);
        const nextSummaries = (team.memberSummaries || []).filter((m) => m.email !== targetEmail);
        const now = FieldValue.serverTimestamp();

        const teamUpdate: Record<string, unknown> = {
          memberEmails: nextEmails,
          memberSummaries: nextSummaries,
          memberCount: nextEmails.length,
          updatedAt: now,
          // Back to DRAFT — leader regains add/remove/leave/ask-approval controls
          submittedAt: null,
          status: null,
          feedback: null
        };
        if (wasApproved) {
          teamUpdate.score = 0;
          teamUpdate.isWinner = false;
        }

        tx.update(teamRef, teamUpdate);
        tx.update(memberRef, {
          role: "INDIVIDUAL",
          teamId: null,
          updatedAt: now
        });
        tx.create(notificationsCollection.doc(), {
          toEmail: targetEmail,
          type: "TEAM_KICKED",
          payload: {
            teamId,
            teamName: team.name,
            reason: "ADMIN_REMOVED"
          },
          read: false,
          createdAt: now
        });
        tx.create(notificationsCollection.doc(), {
          toEmail: team.leaderEmail,
          type: "TEAM_STATUS",
          payload: {
            teamId,
            teamName: team.name,
            status: "DRAFT",
            feedback: wasApproved
              ? `Admin removed ${member.name || targetEmail}. Team is back to draft — refill and ask for approval again.`
              : `Admin removed ${member.name || targetEmail}. Open slot available.`
          },
          read: false,
          createdAt: now
        });

        bag.team = {
          ...team,
          memberEmails: nextEmails,
          memberSummaries: nextSummaries,
          memberCount: nextEmails.length,
          submittedAt: null,
          status: null,
          feedback: null,
          score: wasApproved ? 0 : team.score,
          isWinner: wasApproved ? false : team.isWinner
        };
      });

      const notifyEmails = [...new Set([targetEmail, ...(bag.team?.memberEmails || [])])];
      invalidateUsers(notifyEmails);
      bustDirectory();
      if (bag.team) {
        seedTeamCache(bag.team);
        void pushSquadToTeam(teamId, [targetEmail], bag.team);
        void pushLiveBundle(notifyEmails);
        const hydrated = await hydrateTeam(bag.team);
        sendData(res, publicTeam(hydrated));
      } else {
        sendData(res, { teamId, memberEmail: targetEmail, removed: true });
      }
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.get("/admin/users", validate({ query: adminUsersQuerySchema }), async (req, res, next) => {
  try {
    const query = req.query as unknown as { role?: Role; q?: string };

    type AdminUserRow = ReturnType<typeof publicAdminUser> & {
      teamCode: string | null;
      teamName: string | null;
    };

    let allUsers = getCachedAdminUsers<AdminUserRow[]>();
    if (!allUsers) {
      const epoch = beginAdminUsersFill();
      const snapshot = await usersCollection.get();
      const users = snapshot.docs
        .map(userFromSnap)
        .filter((user): user is UserDoc => Boolean(user));

      const teamsSnap = await teamsCollection.get();
      const teamById = new Map(
        teamsSnap.docs.map((doc) => {
          const team = teamFromSnap(doc);
          return [doc.id, team] as const;
        })
      );

      allUsers = users
        .sort((a, b) => {
          const toMs = (value: unknown) => {
            if (!value) return 0;
            if (value instanceof Date) return value.getTime();
            if (typeof value === "string") {
              const t = new Date(value).getTime();
              return Number.isFinite(t) ? t : 0;
            }
            if (typeof value === "object" && value !== null && "toDate" in value) {
              try {
                return (value as { toDate: () => Date }).toDate().getTime();
              } catch {
                return 0;
              }
            }
            return 0;
          };
          return toMs(b.createdAt) - toMs(a.createdAt) || a.name.localeCompare(b.name);
        })
        .map((user) => {
          const team = user.teamId ? teamById.get(user.teamId) : null;
          return {
            ...publicAdminUser(user),
            teamCode: team?.teamCode ?? null,
            teamName: team?.name ?? null
          };
        });

      setCachedAdminUsersIfCurrent(epoch, allUsers);
    }

    let users = allUsers;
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

    sendData(res, users);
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
            const teamUpdate: Record<string, unknown> = {
              memberEmails: nextEmails,
              memberSummaries: nextSummaries,
              memberCount: nextEmails.length,
              updatedAt: now
            };
            // Roster change → back to DRAFT (including demoting APPROVED)
            if (team.submittedAt || team.status) {
              teamUpdate.submittedAt = null;
              teamUpdate.status = null;
              teamUpdate.feedback = null;
            }
            if (team.status === "APPROVED") {
              teamUpdate.score = 0;
              teamUpdate.isWinner = false;
            }
            tx.update(teamRef, teamUpdate);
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

      // Remove Auth account + revoke sessions (after Firestore commit).
      await revokeAndDeleteAuthUser(targetEmail);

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
    const countsPromise = teamsCollection.select("problemStatementId").get().then((snap) => {
      const counts = new Map<string, number>();
      for (const doc of snap.docs) {
        const id = doc.data()?.problemStatementId;
        if (typeof id === "string" && id) {
          counts.set(id, (counts.get(id) || 0) + 1);
        }
      }
      return counts;
    });

    type AdminPs = ReturnType<typeof publicProblemStatement> & { selectedByTeamsCount: number };
    const withCounts = (
      items: ReturnType<typeof publicProblemStatement>[],
      counts: Map<string, number>
    ): AdminPs[] =>
      items.map((ps) => ({
        ...ps,
        selectedByTeamsCount: counts.get(ps.id) || 0
      }));

    const cached = getCachedAdminProblemStatements<ReturnType<typeof publicProblemStatement>[]>();
    if (cached) {
      const counts = await countsPromise;
      sendData(res, withCounts(cached, counts));
      return;
    }

    const epoch = beginAdminProblemStatementsFill();
    const snapshot = await problemStatementsCollection.orderBy("createdAt", "desc").get();
    const { items: ensured, wrote } = await ensureProblemStatementCodes(
      snapshot.docs.map((doc) => ({
        id: doc.id,
        data: doc.data() as Omit<ProblemStatementDoc, "id">
      }))
    );
    if (wrote) invalidateProblemStatements();
    // Cache without live selection counts (re-applied on every read).
    const items = ensured.map((ps) => publicProblemStatement(ps));
    setCachedAdminProblemStatementsIfCurrent(epoch, items);
    const counts = await countsPromise;
    sendData(res, withCounts(items, counts));
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/themes", async (_req, res, next) => {
  try {
    const snapshot = await themesCollection.orderBy("createdAt", "desc").get();
    const items = snapshot.docs.map((doc) =>
      publicTheme({ id: doc.id, ...(doc.data() as Omit<ThemeDoc, "id">) })
    );
    // HARDWARE → SOFTWARE → MISC; then sortOrder / name
    items.sort((a, b) => {
      const ra = a.category === "HARDWARE" ? 0 : a.category === "SOFTWARE" ? 1 : a.category === "MISC" ? 2 : 9;
      const rb = b.category === "HARDWARE" ? 0 : b.category === "SOFTWARE" ? 1 : b.category === "MISC" ? 2 : 9;
      if (ra !== rb) return ra - rb;
      return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name);
    });
    sendData(res, items);
  } catch (error) {
    next(error);
  }
});

adminRouter.post(
  "/admin/themes",
  validate({ body: themeSchema }),
  async (req, res, next) => {
    try {
      const ref = themesCollection.doc();
      const now = FieldValue.serverTimestamp();
      const name = String(req.body.name).trim();
      const category = req.body.category as "HARDWARE" | "SOFTWARE" | "MISC";
      const description = String(req.body.description || "").trim();
      const doc = {
        id: ref.id,
        name,
        description,
        category,
        status: "DRAFT" as const,
        sortOrder: Date.now(),
        postedByEmail: req.currentUser!.email,
        publishedAt: null,
        createdAt: now
      };
      await ref.create(doc);

      // Misc themes are the brief itself — auto-create the selectable problem statement.
      if (category === "MISC") {
        const psRef = problemStatementsCollection.doc();
        const code = await allocateProblemStatementCode("MISC");
        await psRef.create({
          id: psRef.id,
          code,
          themeId: ref.id,
          title: name,
          description,
          postedByEmail: req.currentUser!.email,
          status: "DRAFT",
          publishedAt: null,
          createdAt: now
        });
      }

      invalidateProblemStatements();
      sendData(
        res,
        publicTheme({
          id: ref.id,
          name,
          description,
          category,
          status: "DRAFT",
          sortOrder: doc.sortOrder,
          postedByEmail: req.currentUser!.email,
          publishedAt: null,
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
  "/admin/themes/:themeId",
  validate({ params: adminThemeIdParamsSchema }),
  async (req, res, next) => {
    try {
      const { themeId } = req.params as { themeId: string };
      const themeRef = themesCollection.doc(themeId);
      const themeSnap = await themeRef.get();
      if (!themeSnap.exists) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Theme was not found.");
      }

      const psSnap = await problemStatementsCollection.where("themeId", "==", themeId).get();
      let teamsReset = 0;
      for (const doc of psSnap.docs) {
        const cleared = await clearTeamsWithProblemStatement(doc.id);
        teamsReset += cleared.length;
        for (const team of cleared) {
          seedTeamCache(team);
          void pushSquadToTeam(team.id, team.memberEmails, team);
        }
        await doc.ref.delete();
      }

      await themeRef.delete();
      invalidateProblemStatements();
      if (teamsReset) invalidateDirectoryTeamCaches();
      sendData(res, { id: themeId, deleted: true, problemStatementsDeleted: psSnap.size, teamsReset });
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.post(
  "/admin/problem-statements",
  validate({ body: problemStatementSchema }),
  async (req, res, next) => {
    try {
      const themeId = String(req.body.themeId);
      const themeSnap = await themesCollection.doc(themeId).get();
      if (!themeSnap.exists) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Theme was not found.");
      }
      const themeData = themeSnap.data() as Omit<ThemeDoc, "id">;
      if (themeData.category === "MISC") {
        throw new HttpError(
          400,
          ERROR_CODES.BAD_REQUEST,
          "Misc — Student Innovation themes are selected directly. Add the brief in the theme description instead of nested problem statements."
        );
      }

      const ref = problemStatementsCollection.doc();
      const now = FieldValue.serverTimestamp();
      const category = (themeData.category || "HARDWARE") as ThemeDoc["category"];
      const code = req.body.code
        ? await assertPsCodeAvailable(String(req.body.code))
        : await allocateProblemStatementCode(category);
      const doc: Omit<ProblemStatementDoc, "createdAt"> & { createdAt: FirebaseFirestore.FieldValue } = {
        id: ref.id,
        code,
        themeId,
        title: req.body.title,
        description: req.body.description,
        postedByEmail: req.currentUser!.email,
        status: "DRAFT",
        publishedAt: null,
        createdAt: now
      };
      await ref.create(doc);

      invalidateProblemStatements();

      sendData(
        res,
        publicProblemStatement({
          id: ref.id,
          code,
          themeId,
          title: req.body.title,
          description: req.body.description,
          postedByEmail: req.currentUser!.email,
          status: "DRAFT",
          publishedAt: null,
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
      const clearedTeams = await clearTeamsWithProblemStatement(id);
      await ref.delete();
      invalidateProblemStatements();
      if (clearedTeams.length) {
        invalidateDirectoryTeamCaches();
      }
      for (const team of clearedTeams) {
        seedTeamCache(team);
        void pushSquadToTeam(team.id, team.memberEmails, team);
      }
      sendData(res, { id, deleted: true, teamsReset: clearedTeams.length });
    } catch (error) {
      next(error);
    }
  }
);

/** Publish drafts by scope: all | themes | problemStatements */
adminRouter.post(
  "/admin/problem-statements/publish",
  validate({ body: publishDraftsSchema }),
  async (req, res, next) => {
    try {
      const scope = (req.body.scope || "all") as "all" | "themes" | "problemStatements";
      const publishThemes = scope === "all" || scope === "themes";
      const publishPs = scope === "all" || scope === "problemStatements";

      const [psSnap, themeSnap] = await Promise.all([
        publishPs
          ? problemStatementsCollection.where("status", "==", "DRAFT").get()
          : Promise.resolve({ empty: true, docs: [] as FirebaseFirestore.QueryDocumentSnapshot[] }),
        publishThemes
          ? themesCollection.where("status", "==", "DRAFT").get()
          : Promise.resolve({ empty: true, docs: [] as FirebaseFirestore.QueryDocumentSnapshot[] })
      ]);

      if (psSnap.empty && themeSnap.empty) {
        sendData(res, { published: 0, themesPublished: 0, items: [], themes: [], scope });
        return;
      }

      const now = FieldValue.serverTimestamp();
      const batchSize = 400;
      const publishedIds: string[] = [];
      const publishedThemeIds: string[] = [];

      const commitChunks = async (
        docs: FirebaseFirestore.QueryDocumentSnapshot[],
        ids: string[]
      ) => {
        for (let i = 0; i < docs.length; i += batchSize) {
          const chunk = docs.slice(i, i + batchSize);
          const batch = firestore.batch();
          chunk.forEach((docSnap) => {
            batch.update(docSnap.ref, {
              status: "LIVE",
              publishedAt: now,
              updatedAt: now
            });
            ids.push(docSnap.id);
          });
          await batch.commit();
        }
      };

      if (publishThemes) await commitChunks(themeSnap.docs, publishedThemeIds);

      // Themes-only publish: also go-live Misc linked briefs so Challenges can select them.
      let miscBriefDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
      if (publishThemes && !publishPs) {
        const miscThemeIds = themeSnap.docs
          .filter((d) => (d.data() as { category?: string }).category === "MISC")
          .map((d) => d.id);
        for (const themeId of miscThemeIds) {
          const linked = await problemStatementsCollection
            .where("themeId", "==", themeId)
            .where("status", "==", "DRAFT")
            .get();
          miscBriefDocs = miscBriefDocs.concat(linked.docs);
        }
        if (miscBriefDocs.length) {
          await commitChunks(miscBriefDocs, publishedIds);
        }
      }

      if (publishPs) await commitChunks(psSnap.docs, publishedIds);

      invalidateProblemStatements();

      const items = [
        ...(publishPs
          ? psSnap.docs.map((docSnap) =>
              publicProblemStatement({
                id: docSnap.id,
                ...(docSnap.data() as Omit<ProblemStatementDoc, "id">),
                status: "LIVE",
                publishedAt: new Date()
              })
            )
          : []),
        ...miscBriefDocs.map((docSnap) =>
          publicProblemStatement({
            id: docSnap.id,
            ...(docSnap.data() as Omit<ProblemStatementDoc, "id">),
            status: "LIVE",
            publishedAt: new Date()
          })
        )
      ];
      const themes = publishThemes
        ? themeSnap.docs.map((docSnap) =>
            publicTheme({
              id: docSnap.id,
              ...(docSnap.data() as Omit<ThemeDoc, "id">),
              status: "LIVE",
              publishedAt: new Date()
            })
          )
        : [];

      sendData(res, {
        published: publishedIds.length,
        themesPublished: publishedThemeIds.length,
        ids: publishedIds,
        themeIds: publishedThemeIds,
        items,
        themes,
        scope
      });
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.post(
  "/admin/themes/:themeId/publish",
  validate({ params: adminThemeIdParamsSchema }),
  async (req, res, next) => {
    try {
      const { themeId } = req.params as { themeId: string };
      const themeRef = themesCollection.doc(themeId);
      const themeSnap = await themeRef.get();
      if (!themeSnap.exists) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Theme was not found.");
      }
      const data = themeSnap.data() as Omit<ThemeDoc, "id">;
      if (data.status === "LIVE") {
        sendData(res, publicTheme({ id: themeId, ...data }));
        return;
      }
      const now = FieldValue.serverTimestamp();
      await themeRef.update({
        status: "LIVE",
        publishedAt: now,
        updatedAt: now
      });

      // Misc brief PS is created with the theme — publish it too.
      if (data.category === "MISC") {
        const psSnap = await problemStatementsCollection.where("themeId", "==", themeId).get();
        const batch = firestore.batch();
        psSnap.docs.forEach((docSnap) => {
          if ((docSnap.data() as { status?: string }).status === "DRAFT") {
            batch.update(docSnap.ref, {
              status: "LIVE",
              publishedAt: now,
              updatedAt: now
            });
          }
        });
        if (!psSnap.empty) await batch.commit();
      }

      invalidateProblemStatements();
      sendData(
        res,
        publicTheme({
          id: themeId,
          ...data,
          status: "LIVE",
          publishedAt: new Date()
        })
      );
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.post(
  "/admin/problem-statements/:id/publish",
  validate({ params: adminProblemStatementIdParamsSchema }),
  async (req, res, next) => {
    try {
      const { id } = req.params as { id: string };
      const ref = problemStatementsCollection.doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Problem statement was not found.");
      }
      const data = snap.data() as Omit<ProblemStatementDoc, "id">;
      if (data.status === "LIVE") {
        sendData(res, publicProblemStatement({ id, ...data }));
        return;
      }
      const now = FieldValue.serverTimestamp();
      await ref.update({
        status: "LIVE",
        publishedAt: now,
        updatedAt: now
      });
      invalidateProblemStatements();
      sendData(
        res,
        publicProblemStatement({
          id,
          ...data,
          status: "LIVE",
          publishedAt: new Date()
        })
      );
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.get("/admin/presentations/export", async (_req, res, next) => {
  try {
    const snap = await teamsCollection.get();
    const teams = snap.docs
      .map((doc) => teamFromSnap(doc))
      .filter((team): team is TeamDoc => Boolean(team?.presentation?.storagePath));

    if (!teams.length) {
      throw new HttpError(404, ERROR_CODES.NOT_FOUND, "No presentations have been uploaded yet.");
    }

    const usedNames = new Set<string>();
    const zipName = "sih-sprint-2026-presentations.zip";

    res.setTimeout(15 * 60 * 1000);
    res.status(200);
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${zipName}"`);
    res.setHeader("X-Presentation-Count", String(teams.length));
    res.setHeader("Access-Control-Expose-Headers", "X-Presentation-Count, Content-Disposition");

    const archive = archiver("zip", { zlib: { level: 0 } });
    archive.on("error", (error: Error) => {
      if (!res.headersSent) {
        next(error);
        return;
      }
      res.destroy(error);
    });
    archive.pipe(res);

    for (const team of teams) {
      const storagePath = team.presentation!.storagePath;
      try {
        const object = await getPresentationObject(storagePath);
        const body = object.Body;
        if (!body) continue;
        const stream =
          typeof (body as { pipe?: unknown }).pipe === "function"
            ? (body as NodeJS.ReadableStream)
            : Readable.fromWeb(body as import("node:stream/web").ReadableStream);
        const entryName = presentationExportFileName(
          team.name,
          team.presentation?.fileName,
          usedNames
        );
        archive.append(stream, { name: entryName });
      } catch (error) {
        console.warn(
          `[s3] skip presentation for team ${team.id}:`,
          error instanceof Error ? error.message : error
        );
      }
    }

    await archive.finalize();
  } catch (error) {
    if (!res.headersSent) {
      next(error);
    }
  }
});

adminRouter.get(
  "/admin/teams/:teamId/presentation/download-url",
  validate({ params: adminTeamIdParamsSchema }),
  async (req, res, next) => {
    try {
      const { teamId } = req.params as { teamId: string };
      const team = teamFromSnap(await teamsCollection.doc(teamId).get());
      if (!team) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
      }
      if (!team.presentation?.storagePath) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "No presentation has been uploaded for this team.");
      }

      const downloadFileName = presentationExportFileName(team.name, team.presentation.fileName);
      const downloadUrl = await createPresentationDownloadUrl(team.presentation.storagePath, {
        fileName: downloadFileName,
        mimeType: team.presentation.mimeType
      });
      sendData(res, {
        downloadUrl,
        fileName: downloadFileName,
        mimeType: team.presentation.mimeType,
        sizeBytes: team.presentation.sizeBytes
      });
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.post(
  "/admin/teams/:teamId/problem-statement/reset",
  validate({ params: adminTeamIdParamsSchema }),
  async (req, res, next) => {
    try {
      const { teamId } = req.params as { teamId: string };
      const team = teamFromSnap(await teamsCollection.doc(teamId).get());
      if (!team) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
      }
      if (!team.problemStatementId) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "This team has not selected a problem statement.");
      }

      const updated = await clearTeamChallengeSubmission(team);
      invalidateDirectoryTeamCaches();
      invalidateProblemStatements();
      const hydrated = await hydrateTeam(updated);
      seedTeamCache(updated);
      sendData(res, publicTeam(hydrated));
      void pushSquadToTeam(teamId, updated.memberEmails, updated);
      void pushLiveBundle(updated.memberEmails);
    } catch (error) {
      next(error);
    }
  }
);
