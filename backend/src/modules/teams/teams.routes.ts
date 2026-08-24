import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { ERROR_CODES, TEAM_MAX_SIZE, type TeamState } from "../../config/constants.js";
import { firestore } from "../../config/firestore.js";
import { invalidateUser, invalidateUsers, setCachedUser } from "../../cache/authCache.js";
import {
  getCachedApprovedTeams,
  getCachedTeamsList,
  invalidateDirectoryCaches,
  invalidateProblemStatements,
  setCachedApprovedTeams,
  setCachedTeamsList
} from "../../cache/listCache.js";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { readRateLimit, writeRateLimit } from "../../middlewares/rateLimit.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { HttpError } from "../../utils/httpError.js";
import { sendData } from "../../utils/apiResponse.js";
import {
  normalizeEmail,
  normalizeTeamCode,
  notificationsCollection,
  problemStatementsCollection,
  teamCodesCollection,
  teamRequestsCollection,
  teamsCollection,
  usersCollection,
  judgePanelsCollection
} from "../../utils/firestoreRefs.js";
import { getHydratedTeam, hydrateTeam, teamFromSnap, userFromSnap } from "../../utils/firestoreLoaders.js";
import {
  deriveTeamState,
  isProblemStatementLive,
  publicJudgePanel,
  publicTeam,
  publicTeamLight,
  sortTeamsByScoreDesc
} from "../../utils/serializers.js";
import type {
  JudgePanelDoc,
  ProblemStatementDoc,
  TeamDoc,
  TeamRequestDoc,
  UserDoc
} from "../../types/models.js";
import { readAppSettings, redactPublicTeamResults } from "../../utils/appSettings.js";
import { commitTeamCode, findAvailableTeamCode } from "../../utils/teamCodes.js";
import {
  assertTeamNameAvailable,
  commitTeamName,
  normalizeTeamNameKey,
  releaseTeamName
} from "../../utils/teamNames.js";
import { emailJoinDecision, emailJoinRequest } from "../../services/emailService.js";
import {
  emitOpenworldUpdate,
  pushLiveBundle,
  pushSquadToTeam,
  pushSquadToUser
} from "../../realtime/broadcast.js";
import { invalidateSquadCache, seedTeamCache } from "../../realtime/snapshots.js";
import {
  createTeamSchema,
  idParamSchema,
  joinTeamSchema,
  kickMemberParamsSchema,
  listTeamsQuerySchema,
  presentationConfirmSchema,
  presentationUploadUrlSchema,
  respondRequestSchema,
  selectProblemStatementSchema,
  teamIdParamSchema,
  updateTeamNameSchema
} from "./teams.validation.js";
import {
  createPptTemplateDownloadUrl,
  createPresentationDownloadUrl,
  createPresentationUploadUrl,
  deletePresentationFile,
  isAllowedPresentationMime,
  MAX_PRESENTATION_BYTES,
  PPT_TEMPLATE_FILE_NAME,
  verifyPresentationFile
} from "../../utils/storage.js";
import { computeProblemStatementNumber, sanitizeStaleTeamChallengeSubmission } from "../../utils/teamChallenge.js";

export const teamsRouter = Router();

teamsRouter.use(authMiddleware, requireUser);

teamsRouter.get("/settings", readRateLimit, async (_req, res, next) => {
  try {
    sendData(res, await readAppSettings());
  } catch (error) {
    next(error);
  }
});

function requestFromSnap(snapshot: FirebaseFirestore.DocumentSnapshot): TeamRequestDoc | null {
  if (!snapshot.exists) return null;
  return { id: snapshot.id, ...(snapshot.data() as Omit<TeamRequestDoc, "id">) };
}

function filterByState(team: TeamDoc, state?: TeamState) {
  return state ? deriveTeamState(team) === state : true;
}

function memberCountOf(team: Pick<TeamDoc, "memberEmails" | "memberCount">) {
  return typeof team.memberCount === "number" ? team.memberCount : (team.memberEmails?.length ?? 0);
}

function bustDirectory() {
  invalidateDirectoryCaches();
  emitOpenworldUpdate();
}

function isTeamApproved(team: Pick<TeamDoc, "status">) {
  return team.status === "APPROVED";
}

function assertTeamLeader(user: UserDoc, team: TeamDoc, message = "Only the team leader can perform this action.") {
  if (user.role !== "LEADER" || team.leaderEmail !== user.email) {
    throw new HttpError(403, ERROR_CODES.FORBIDDEN, message);
  }
}

async function assertPptTemplateLeader(user: UserDoc) {
  if (user.role === "LEADER") return;
  if (user.teamId) {
    const team = teamFromSnap(await teamsCollection.doc(user.teamId).get());
    if (team && team.leaderEmail === user.email) return;
  }
  throw new HttpError(
    403,
    ERROR_CODES.FORBIDDEN,
    "Only the team leader can download the PPT template."
  );
}

type LightTeam = ReturnType<typeof publicTeamLight>;

/** Attach panel serial + judge names to scores for Ranked breakdown. */
async function withJudgeBreakdown(teams: LightTeam[]) {
  const panelIds = Array.from(
    new Set(teams.map((t) => t.judgePanelId).filter((id): id is string => Boolean(id)))
  );
  if (!panelIds.length) {
    return teams.map((team) => ({
      ...team,
      judgePanel: null as null | {
        id: string;
        serialNumber: number;
        serialLabel: string;
      },
      judgeBreakdown: [] as Array<{
        judgeId: string;
        name: string;
        order: number;
        value: number;
      }>
    }));
  }

  const snaps = await Promise.all(panelIds.map((id) => judgePanelsCollection.doc(id).get()));
  const panels = new Map<string, ReturnType<typeof publicJudgePanel>>();
  snaps.forEach((snap) => {
    if (!snap.exists) return;
    panels.set(
      snap.id,
      publicJudgePanel({ id: snap.id, ...(snap.data() as Omit<JudgePanelDoc, "id">) })
    );
  });

  return teams.map((team) => {
    const panel = team.judgePanelId ? panels.get(team.judgePanelId) : null;
    if (!panel) {
      return {
        ...team,
        judgePanel: null,
        judgeBreakdown: []
      };
    }
    const scoreById = new Map((team.judgeScores || []).map((s) => [s.judgeId, s.value]));
    return {
      ...team,
      judgePanel: {
        id: panel.id,
        serialNumber: panel.serialNumber,
        serialLabel: panel.serialLabel
      },
      judgeBreakdown: panel.judges.map((j) => ({
        judgeId: j.id,
        name: j.name,
        order: j.order,
        value: scoreById.get(j.id) ?? 0
      }))
    };
  });
}

function assertTeamMember(user: UserDoc, team: TeamDoc) {
  if (!team.memberEmails.includes(user.email)) {
    throw new HttpError(403, ERROR_CODES.FORBIDDEN, "You are not a member of this team.");
  }
}

/** After approval, only admins may alter the squad — leaders cannot. */
function assertTeamNotLockedByApproval(team: TeamDoc, action: string) {
  if (isTeamApproved(team)) {
    throw new HttpError(
      403,
      ERROR_CODES.FORBIDDEN,
      `This team is approved. Only an admin can ${action}.`
    );
  }
}

/** Roster changes always return the team to DRAFT (clears pending/approved/rejected). */
function applyRosterChangeClearsReview(
  teamUpdate: Record<string, unknown>,
  team: Pick<TeamDoc, "status" | "submittedAt" | "score">
) {
  if (team.submittedAt || team.status) {
    teamUpdate.submittedAt = null;
    teamUpdate.status = null;
    teamUpdate.feedback = null;
  }
  if (team.status === "APPROVED") {
    teamUpdate.score = 0;
    teamUpdate.isWinner = false;
  }
}

teamsRouter.get(
  "/teams/ppt-template/download-url",
  readRateLimit,
  async (req, res, next) => {
    try {
      await assertPptTemplateLeader(req.currentUser!);
      const downloadUrl = await createPptTemplateDownloadUrl();
      sendData(res, {
        downloadUrl,
        fileName: PPT_TEMPLATE_FILE_NAME
      });
    } catch (error) {
      next(error);
    }
  }
);

teamsRouter.get("/teams/mine", readRateLimit, async (req, res, next) => {
  try {
    const user = req.currentUser!;
    if (!user.teamId) {
      sendData(res, null);
      return;
    }
    const teamSnap = await teamsCollection.doc(user.teamId).get();
    const teamDoc = teamFromSnap(teamSnap);
    if (!teamDoc) {
      sendData(res, null);
      return;
    }
    const sanitizedDoc = await sanitizeStaleTeamChallengeSubmission(teamDoc);
    const hydrated = await hydrateTeam(sanitizedDoc);
    sendData(res, {
      team: publicTeam(hydrated),
      role: user.role,
      myEmail: user.email
    });
  } catch (error) {
    next(error);
  }
});

teamsRouter.get("/teams/requests/mine", readRateLimit, async (req, res, next) => {
  try {
    const email = req.currentUser!.email;
    const snapshot = await teamRequestsCollection
      .where("fromEmail", "==", email)
      .where("status", "==", "PENDING")
      .limit(1)
      .get();

    if (snapshot.empty) {
      sendData(res, null);
      return;
    }

    const request = requestFromSnap(snapshot.docs[0])!;
    const team = await getHydratedTeam(request.teamId);
    sendData(res, {
      request,
      team: team ? publicTeam(team) : null
    });
  } catch (error) {
    next(error);
  }
});

teamsRouter.get("/teams/:teamId/requests", readRateLimit, validate({ params: teamIdParamSchema }), async (req, res, next) => {
  try {
    const leader = req.currentUser!;
    const { teamId } = req.params as { teamId: string };
    const team = teamFromSnap(await teamsCollection.doc(teamId).get());
    if (!team) {
      throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
    }
    if (team.leaderEmail !== leader.email) {
      throw new HttpError(403, ERROR_CODES.FORBIDDEN, "Only the team leader can view join requests.");
    }

    const snapshot = await teamRequestsCollection
      .where("teamId", "==", teamId)
      .where("status", "==", "PENDING")
      .get();

    const emails = [...new Set(snapshot.docs.map((d) => String(d.data().fromEmail || "").toLowerCase()).filter(Boolean))];
    const snaps = emails.length
      ? await firestore.getAll(...emails.map((e) => usersCollection.doc(e)))
      : [];
    const byEmail = new Map(snaps.map((s) => [s.id, userFromSnap(s)]));

    const requests = snapshot.docs.map((doc) => {
      const request = requestFromSnap(doc)!;
      const requester = byEmail.get(request.fromEmail);
      return {
        id: request.id,
        teamId: request.teamId,
        fromEmail: request.fromEmail,
        status: request.status,
        name: requester?.name ?? request.fromEmail,
        createdAt: request.createdAt ?? null
      };
    });

    sendData(res, requests);
  } catch (error) {
    next(error);
  }
});

teamsRouter.get("/teams", readRateLimit, validate({ query: listTeamsQuerySchema }), async (req, res, next) => {
  try {
    const query = req.query as unknown as { state?: TeamState; status?: TeamState; hasVacancy?: boolean };
    const requestedState = query.state ?? query.status;
    const cacheKey = `state=${requestedState || "ALL"}&vacancy=${query.hasVacancy ? "1" : "0"}`;

    if (requestedState === "APPROVED" && !query.hasVacancy) {
      const cached = getCachedApprovedTeams<Awaited<ReturnType<typeof withJudgeBreakdown>>>();
      if (cached) {
        const { resultsDeclared } = await readAppSettings();
        const ordered = sortTeamsByScoreDesc(cached);
        sendData(res, resultsDeclared ? ordered : ordered.map((team) => redactPublicTeamResults(team)));
        return;
      }
    } else {
      const cached = getCachedTeamsList<ReturnType<typeof publicTeamLight>[]>(cacheKey);
      if (cached) {
        sendData(res, cached);
        return;
      }
    }

    let teams: TeamDoc[] = [];
    if (requestedState === "APPROVED") {
      const snapshot = await teamsCollection.where("status", "==", "APPROVED").get();
      teams = snapshot.docs.map(teamFromSnap).filter((t): t is TeamDoc => Boolean(t));
    } else {
      const snapshot = await teamsCollection.get();
      teams = snapshot.docs.map(teamFromSnap).filter((t): t is TeamDoc => Boolean(t));
      if (requestedState) {
        teams = teams.filter((team) => filterByState(team, requestedState));
      }
    }

    if (query.hasVacancy) {
      teams = teams.filter((team) => memberCountOf(team) < (team.maxSize || TEAM_MAX_SIZE));
    }

    const light =
      requestedState === "APPROVED"
        ? sortTeamsByScoreDesc(teams.map(publicTeamLight))
        : teams
            .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
            .map(publicTeamLight);

    if (requestedState === "APPROVED" && !query.hasVacancy) {
      const payload = light;
      setCachedApprovedTeams(payload);
      const { resultsDeclared } = await readAppSettings();
      sendData(res, resultsDeclared ? payload : payload.map((team) => redactPublicTeamResults(team)));
      return;
    }

    setCachedTeamsList(cacheKey, light);
    sendData(res, light);
  } catch (error) {
    next(error);
  }
});

teamsRouter.post("/teams", writeRateLimit, validate({ body: createTeamSchema }), async (req, res, next) => {
  try {
    const me = req.currentUser!;
    const email = me.email;
    const teamId = teamsCollection.doc().id;
    const teamRef = teamsCollection.doc(teamId);
    let reservedCode = "";
    let createdTeam: TeamDoc | null = null;

    await firestore.runTransaction(async (tx) => {
      const userRef = usersCollection.doc(email);
      const userSnap = await tx.get(userRef);
      const user = userFromSnap(userSnap);
      if (!user) {
        throw new HttpError(401, ERROR_CODES.UNAUTHORIZED, "Create a profile before creating a team.");
      }
      if (user.teamId) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "You already belong to a team.");
      }

      const now = FieldValue.serverTimestamp();
      const teamName = String(req.body.name || "").trim();

      // ALL reads first
      await assertTeamNameAvailable(tx, teamId, teamName);
      reservedCode = await findAvailableTeamCode(tx);

      // THEN writes
      commitTeamCode(tx, reservedCode, teamId, now);
      commitTeamName(tx, teamId, teamName, now);
      const teamPayload = {
        id: teamId,
        teamCode: reservedCode,
        name: teamName,
        leaderEmail: email,
        memberEmails: [email],
        memberCount: 1,
        memberSummaries: [
          {
            email,
            name: user.name,
            agentCardId: user.agentCardId ?? null
          }
        ],
        maxSize: TEAM_MAX_SIZE,
        status: null,
        feedback: null,
        submittedAt: null,
        reviewedAt: null,
        createdAt: now,
        updatedAt: now
      };
      tx.create(teamRef, teamPayload);
      tx.update(userRef, {
        role: "LEADER",
        teamId,
        updatedAt: now
      });

      createdTeam = {
        ...teamPayload,
        createdAt: new Date(),
        updatedAt: new Date(),
        submittedAt: null,
        reviewedAt: null,
        status: null,
        feedback: null,
        score: 0
      } as TeamDoc;
    });

    const leaderUser: UserDoc = { ...me, role: "LEADER", teamId };
    invalidateUser(email);
    setCachedUser(leaderUser);
    bustDirectory();
    if (createdTeam) seedTeamCache(createdTeam);

    sendData(res, publicTeamLight(createdTeam!), 201);
    void pushLiveBundle([email]);
  } catch (error) {
    next(error);
  }
});

teamsRouter.post("/teams/join", writeRateLimit, validate({ body: joinTeamSchema }), async (req, res, next) => {
  try {
    const fromEmail = req.currentUser!.email;
    let requestId = "";
    const bag: { team: TeamDoc | null } = { team: null };
    let requesterName = req.currentUser!.name;

    await firestore.runTransaction(async (tx) => {
      const userRef = usersCollection.doc(fromEmail);
      const userSnap = await tx.get(userRef);
      const user = userFromSnap(userSnap);
      if (!user) {
        throw new HttpError(401, ERROR_CODES.UNAUTHORIZED, "Create a profile before joining a team.");
      }
      if (user.teamId) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "You already belong to a team.");
      }
      requesterName = user.name;

      const code = normalizeTeamCode(req.body.teamCode);
      const codeSnap = await tx.get(teamCodesCollection.doc(code));
      if (!codeSnap.exists) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team code was not found.");
      }

      const { teamId } = codeSnap.data() as { teamId: string };
      const teamRef = teamsCollection.doc(teamId);
      const team = teamFromSnap(await tx.get(teamRef));
      if (!team) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
      }
      bag.team = team;

      if (isTeamApproved(team)) {
        throw new HttpError(403, ERROR_CODES.FORBIDDEN, "This team is approved and is no longer accepting members.");
      }
      if (memberCountOf(team) >= team.maxSize) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "This team is already full.");
      }
      if (team.memberEmails.includes(fromEmail)) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "You are already a member of this team.");
      }

      const duplicateRequest = await tx.get(
        teamRequestsCollection.where("fromEmail", "==", fromEmail).where("status", "==", "PENDING").limit(1)
      );
      if (!duplicateRequest.empty) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "You already have a pending join request.");
      }

      const requestRef = teamRequestsCollection.doc();
      requestId = requestRef.id;
      const now = FieldValue.serverTimestamp();

      tx.create(requestRef, {
        id: requestId,
        teamId,
        fromEmail,
        status: "PENDING",
        createdAt: now,
        updatedAt: now
      });
      tx.create(notificationsCollection.doc(), {
        toEmail: team.leaderEmail,
        type: "JOIN_REQUEST",
        payload: {
          requestId,
          teamId,
          requesterName: user.name
        },
        read: false,
        createdAt: now
      });
    });

    const request: TeamRequestDoc = {
      id: requestId,
      teamId: bag.team!.id,
      fromEmail,
      status: "PENDING",
      createdAt: new Date(),
      updatedAt: new Date()
    };

    if (bag.team) {
      void emailJoinRequest(bag.team.leaderEmail, requesterName, bag.team.name, bag.team.teamCode).catch(
        () => undefined
      );
      void pushLiveBundle([fromEmail, bag.team.leaderEmail]);
    } else {
      void pushLiveBundle([fromEmail]);
    }
    sendData(res, request, 201);
  } catch (error) {
    next(error);
  }
});

teamsRouter.post(
  "/teams/requests/:id/respond",
  writeRateLimit,
  validate({ params: idParamSchema, body: respondRequestSchema }),
  async (req, res, next) => {
    try {
      const leader = req.currentUser!;
      const bag: {
        request: TeamRequestDoc | null;
        team: TeamDoc | null;
        requester: UserDoc | null;
        accepted: boolean;
      } = { request: null, team: null, requester: null, accepted: false };

      await firestore.runTransaction(async (tx) => {
        if (leader.role !== "LEADER") {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "Only team leaders can respond to join requests.");
        }

        const { id } = req.params as { id: string };
        const requestRef = teamRequestsCollection.doc(id);
        const request = requestFromSnap(await tx.get(requestRef));
        if (!request) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Join request was not found.");
        }
        if (request.status !== "PENDING") {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "This join request has already been handled.");
        }

        const teamRef = teamsCollection.doc(request.teamId);
        const requesterRef = usersCollection.doc(request.fromEmail);
        const [teamSnap, requesterSnap] = await Promise.all([tx.get(teamRef), tx.get(requesterRef)]);
        const team = teamFromSnap(teamSnap);
        const requester = userFromSnap(requesterSnap);
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }
        if (team.leaderEmail !== leader.email) {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "You can only manage requests for your team.");
        }
        assertTeamNotLockedByApproval(team, "change the roster");
        if (!requester) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Requester was not found.");
        }

        bag.accepted = req.body.decision === "accept";
        const now = FieldValue.serverTimestamp();

        if (bag.accepted) {
          if (requester.teamId) {
            throw new HttpError(409, ERROR_CODES.CONFLICT, "Requester already belongs to a team.");
          }
          if (memberCountOf(team) >= team.maxSize) {
            throw new HttpError(409, ERROR_CODES.CONFLICT, "This team is already full.");
          }

          const nextEmails = [...team.memberEmails, request.fromEmail];
          const nextSummaries = [
            ...(team.memberSummaries ||
              team.memberEmails.map((memberEmail) => ({
                email: memberEmail,
                name: memberEmail,
                agentCardId: null as string | null
              }))),
            {
              email: request.fromEmail,
              name: requester.name,
              agentCardId: requester.agentCardId ?? null
            }
          ];

          const teamUpdate: Record<string, unknown> = {
            memberEmails: nextEmails,
            memberSummaries: nextSummaries,
            memberCount: nextEmails.length,
            updatedAt: now
          };
          applyRosterChangeClearsReview(teamUpdate, team);
          tx.update(teamRef, teamUpdate);
          tx.update(requesterRef, {
            role: "MEMBER",
            teamId: team.id,
            updatedAt: now
          });

          bag.team = {
            ...team,
            memberEmails: nextEmails,
            memberSummaries: nextSummaries,
            memberCount: nextEmails.length,
            submittedAt: null,
            status: null,
            feedback: null,
            score: team.status === "APPROVED" ? 0 : team.score
          };
          bag.requester = { ...requester, role: "MEMBER", teamId: team.id };
        } else {
          bag.team = team;
          bag.requester = requester;
        }

        tx.update(requestRef, {
          status: bag.accepted ? "ACCEPTED" : "REJECTED",
          updatedAt: now
        });
        tx.create(notificationsCollection.doc(), {
          toEmail: request.fromEmail,
          type: bag.accepted ? "JOIN_ACCEPTED" : "JOIN_REJECTED",
          payload: {
            teamId: team.id,
            teamName: team.name
          },
          read: false,
          createdAt: now
        });

        bag.request = {
          ...request,
          status: bag.accepted ? "ACCEPTED" : "REJECTED"
        };
      });

      if (bag.requester) {
        invalidateUser(bag.requester.email);
        setCachedUser(bag.requester);
      }
      bustDirectory();
      if (bag.team) seedTeamCache(bag.team);

      if (bag.request && bag.team) {
        void emailJoinDecision(
          bag.request.fromEmail,
          bag.accepted ? "accept" : "reject",
          bag.team.name
        ).catch(() => undefined);
        void pushSquadToTeam(bag.team.id, [bag.request.fromEmail, leader.email], bag.team);
        void pushLiveBundle([bag.request.fromEmail, leader.email]);
      }
      sendData(res, bag.request);
    } catch (error) {
      next(error);
    }
  }
);

teamsRouter.post("/teams/requests/:id/cancel", writeRateLimit, validate({ params: idParamSchema }), async (req, res, next) => {
  try {
    const fromEmail = req.currentUser!.email;
    const { id } = req.params as { id: string };
    let outRequest: TeamRequestDoc | null = null;
    let leaderEmail: string | null = null;

    await firestore.runTransaction(async (tx) => {
      const requestRef = teamRequestsCollection.doc(id);
      const request = requestFromSnap(await tx.get(requestRef));
      if (!request) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Join request was not found.");
      }
      if (request.fromEmail !== fromEmail) {
        throw new HttpError(403, ERROR_CODES.FORBIDDEN, "You can only cancel your own request.");
      }
      if (request.status !== "PENDING") {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "Only pending requests can be cancelled.");
      }

      const team = teamFromSnap(await tx.get(teamsCollection.doc(request.teamId)));
      leaderEmail = team?.leaderEmail ?? null;

      tx.update(requestRef, {
        status: "CANCELLED",
        updatedAt: FieldValue.serverTimestamp()
      });
      outRequest = { ...request, status: "CANCELLED" };
    });

    if (leaderEmail) {
      void pushLiveBundle([fromEmail, leaderEmail]);
    } else {
      void pushSquadToUser(fromEmail);
    }
    sendData(res, outRequest);
  } catch (error) {
    next(error);
  }
});

teamsRouter.post(
  "/teams/:teamId/members/:memberEmail/kick",
  writeRateLimit,
  validate({ params: kickMemberParamsSchema }),
  async (req, res, next) => {
    try {
      const leader = req.currentUser!;
      const { teamId, memberEmail } = req.params as { teamId: string; memberEmail: string };
      const targetEmail = normalizeEmail(memberEmail);
      const bag: { team: TeamDoc | null } = { team: null };

      await firestore.runTransaction(async (tx) => {
        if (leader.role !== "LEADER" || leader.teamId !== teamId) {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "Only the team leader can remove members.");
        }
        if (targetEmail === leader.email) {
          throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "You cannot remove yourself as leader.");
        }

        const teamRef = teamsCollection.doc(teamId);
        const memberRef = usersCollection.doc(targetEmail);
        const [teamSnap, memberSnap] = await Promise.all([tx.get(teamRef), tx.get(memberRef)]);
        const team = teamFromSnap(teamSnap);
        const member = userFromSnap(memberSnap);

        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }
        if (team.leaderEmail !== leader.email) {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "You can only manage your own team.");
        }
        assertTeamNotLockedByApproval(team, "remove members");
        if (targetEmail === team.leaderEmail) {
          throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "Cannot remove the team leader.");
        }
        if (!team.memberEmails.includes(targetEmail)) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "That user is not on this team.");
        }
        if (!member || member.teamId !== teamId) {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "Member is not currently on this team.");
        }

        const nextEmails = team.memberEmails.filter((e) => e !== targetEmail);
        const nextSummaries = (team.memberSummaries || []).filter((m) => m.email !== targetEmail);
        const now = FieldValue.serverTimestamp();

        const teamUpdate: Record<string, unknown> = {
          memberEmails: nextEmails,
          memberSummaries: nextSummaries,
          memberCount: nextEmails.length,
          updatedAt: now
        };
        applyRosterChangeClearsReview(teamUpdate, team);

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
            teamName: team.name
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
          score: team.status === "APPROVED" ? 0 : team.score
        };
      });

      invalidateUsers([targetEmail, leader.email]);
      bustDirectory();
      if (bag.team) {
        seedTeamCache(bag.team);
        void pushSquadToTeam(teamId, [targetEmail], bag.team);
        void pushLiveBundle([targetEmail, ...bag.team.memberEmails]);
      }
      sendData(res, { teamId, memberEmail: targetEmail, kicked: true });
    } catch (error) {
      next(error);
    }
  }
);

/** Leader leaves → team is destroyed; every member becomes INDIVIDUAL (lone wolf). */
teamsRouter.delete(
  "/teams/:teamId",
  writeRateLimit,
  validate({ params: teamIdParamSchema }),
  async (req, res, next) => {
    try {
      const leader = req.currentUser!;
      const { teamId } = req.params as { teamId: string };
      let deletedTeamName = "";
      let notifyEmails: string[] = [];

      await firestore.runTransaction(async (tx) => {
        if (leader.role !== "LEADER" || leader.teamId !== teamId) {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "Only the team leader can leave and destroy the team.");
        }

        const teamRef = teamsCollection.doc(teamId);
        const team = teamFromSnap(await tx.get(teamRef));
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }
        if (team.leaderEmail !== leader.email) {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "You can only destroy your own team.");
        }
        assertTeamNotLockedByApproval(team, "disband the team");

        deletedTeamName = team.name;
        notifyEmails = [...new Set([...team.memberEmails, team.leaderEmail])];
        const codeRef = teamCodesCollection.doc(team.teamCode);
        const memberRefs = notifyEmails.map((email) => usersCollection.doc(email));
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
        releaseTeamName(tx, team.name);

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
              teamName: team.name,
              reason: "LEADER_LEFT"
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

      notifyEmails = [...new Set(notifyEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
      invalidateUsers(notifyEmails);
      invalidateSquadCache(notifyEmails, [teamId]);
      bustDirectory();
      void pushLiveBundle(notifyEmails);
      sendData(res, { id: teamId, name: deletedTeamName, deleted: true });
    } catch (error) {
      next(error);
    }
  }
);

teamsRouter.patch(
  "/teams/:teamId",
  writeRateLimit,
  validate({ params: teamIdParamSchema, body: updateTeamNameSchema }),
  async (req, res, next) => {
    try {
      const leader = req.currentUser!;
      const { teamId } = req.params as { teamId: string };
      const name = req.body.name.trim();
      const bag: { team: TeamDoc | null } = { team: null };

      await firestore.runTransaction(async (tx) => {
        const teamRef = teamsCollection.doc(teamId);
        const team = teamFromSnap(await tx.get(teamRef));
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }
        if (team.leaderEmail !== leader.email) {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "Only the team leader can rename the team.");
        }
        assertTeamNotLockedByApproval(team, "rename the team");

        const now = FieldValue.serverTimestamp();
        const oldKey = normalizeTeamNameKey(team.name);
        const newKey = normalizeTeamNameKey(name);

        // ALL reads first
        if (oldKey !== newKey) {
          await assertTeamNameAvailable(tx, teamId, name);
        }

        // THEN writes
        if (oldKey !== newKey) {
          commitTeamName(tx, teamId, name, now, newKey);
          releaseTeamName(tx, team.name);
        }

        tx.update(teamRef, {
          name,
          updatedAt: now
        });
        bag.team = { ...team, name };
      });

      if (bag.team) {
        seedTeamCache(bag.team);
        sendData(res, publicTeamLight(bag.team));
        void pushSquadToTeam(teamId, bag.team.memberEmails, bag.team);
        void pushLiveBundle(bag.team.memberEmails);
      }
    } catch (error) {
      next(error);
    }
  }
);

teamsRouter.post("/teams/:teamId/submit", writeRateLimit, validate({ params: teamIdParamSchema }), async (req, res, next) => {
  try {
    const leader = req.currentUser!;
    const { teamId } = req.params as { teamId: string };
    const bag: { team: TeamDoc | null } = { team: null };

    await firestore.runTransaction(async (tx) => {
      if (leader.role !== "LEADER") {
        throw new HttpError(403, ERROR_CODES.FORBIDDEN, "Only team leaders can submit teams.");
      }

      const teamRef = teamsCollection.doc(teamId);
      const team = teamFromSnap(await tx.get(teamRef));
      if (!team) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
      }
      if (team.leaderEmail !== leader.email) {
        throw new HttpError(403, ERROR_CODES.FORBIDDEN, "You can only submit your own team.");
      }
      if (isTeamApproved(team)) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "This team is already approved.");
      }
      if (team.submittedAt && !team.status) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "This team is already waiting for approval.");
      }
      if (memberCountOf(team) !== TEAM_MAX_SIZE) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, `Team must have all ${TEAM_MAX_SIZE} members before submission.`);
      }

      const now = FieldValue.serverTimestamp();
      tx.update(teamRef, {
        status: null,
        feedback: null,
        submittedAt: now,
        updatedAt: now
      });
      bag.team = { ...team, status: null, feedback: null, submittedAt: new Date() };
    });

    bustDirectory();
    if (bag.team) {
      seedTeamCache(bag.team);
      sendData(res, publicTeamLight(bag.team));
      void pushSquadToTeam(teamId, bag.team.memberEmails, bag.team);
      void pushLiveBundle(bag.team.memberEmails);
    }
  } catch (error) {
    next(error);
  }
});

teamsRouter.post(
  "/teams/:teamId/problem-statement",
  writeRateLimit,
  validate({ params: teamIdParamSchema, body: selectProblemStatementSchema }),
  async (req, res, next) => {
    try {
      const leader = req.currentUser!;
      const { teamId } = req.params as { teamId: string };
      const { problemStatementId } = req.body as { problemStatementId: string };
      const bag: { team: TeamDoc | null } = { team: null };

      const psSnap = await problemStatementsCollection.doc(problemStatementId).get();
      if (!psSnap.exists) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Problem statement was not found.");
      }
      const psData = psSnap.data() as Omit<ProblemStatementDoc, "id">;
      const ps: ProblemStatementDoc = { id: psSnap.id, ...psData };
      if (!isProblemStatementLive(ps)) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Problem statement is not available.");
      }

      const problemStatementNumber = await computeProblemStatementNumber(problemStatementId);
      if (!problemStatementNumber) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Problem statement is not available.");
      }

      await firestore.runTransaction(async (tx) => {
        const teamRef = teamsCollection.doc(teamId);
        let team = teamFromSnap(await tx.get(teamRef));
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }
        assertTeamLeader(leader, team, "Only the team leader can select a problem statement.");
        assertTeamMember(leader, team);

        if (team.problemStatementId) {
          const existingSnap = await tx.get(
            problemStatementsCollection.doc(team.problemStatementId)
          );
          let existingLive = false;
          if (existingSnap.exists) {
            const existingPs: ProblemStatementDoc = {
              id: existingSnap.id,
              ...(existingSnap.data() as Omit<ProblemStatementDoc, "id">)
            };
            existingLive = isProblemStatementLive(existingPs);
          }

          if (existingLive) {
            throw new HttpError(
              409,
              ERROR_CODES.CONFLICT,
              "Your team has already selected a problem statement."
            );
          }

          const now = FieldValue.serverTimestamp();
          if (team.presentation?.storagePath) {
            void deletePresentationFile(team.presentation.storagePath);
          }
          tx.update(teamRef, {
            problemStatementId: null,
            problemStatementNumber: null,
            problemStatementSelectedAt: null,
            presentation: null,
            updatedAt: now
          });
          team = {
            ...team,
            problemStatementId: null,
            problemStatementNumber: null,
            problemStatementSelectedAt: null,
            presentation: null
          };
        }

        const now = FieldValue.serverTimestamp();
        tx.update(teamRef, {
          problemStatementId,
          problemStatementNumber,
          problemStatementSelectedAt: now,
          updatedAt: now
        });
        bag.team = {
          ...team,
          problemStatementId,
          problemStatementNumber,
          problemStatementSelectedAt: new Date()
        };
      });

      if (bag.team) {
        invalidateProblemStatements();
        seedTeamCache(bag.team);
        sendData(res, publicTeamLight(bag.team));
        void pushSquadToTeam(teamId, bag.team.memberEmails, bag.team);
      }
    } catch (error) {
      next(error);
    }
  }
);

teamsRouter.post(
  "/teams/:teamId/presentation/upload-url",
  writeRateLimit,
  validate({ params: teamIdParamSchema, body: presentationUploadUrlSchema }),
  async (req, res, next) => {
    try {
      const leader = req.currentUser!;
      const { teamId } = req.params as { teamId: string };
      const { fileName, mimeType, sizeBytes } = req.body as {
        fileName: string;
        mimeType: string;
        sizeBytes: number;
      };

      if (!isAllowedPresentationMime(mimeType)) {
        throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "Only PowerPoint files (.ppt, .pptx) are allowed.");
      }
      if (sizeBytes > MAX_PRESENTATION_BYTES) {
        throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "Presentation file is too large.");
      }

      const teamRef = teamsCollection.doc(teamId);
      const team = teamFromSnap(await teamRef.get());
      if (!team) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
      }
      assertTeamLeader(leader, team, "Only the team leader can upload a presentation.");
      assertTeamMember(leader, team);
      if (!team.problemStatementId) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "Select a problem statement before uploading a presentation.");
      }

      const { uploadUrl, storagePath } = await createPresentationUploadUrl(teamId, fileName, mimeType);
      sendData(res, { uploadUrl, storagePath });
    } catch (error) {
      next(error);
    }
  }
);

teamsRouter.post(
  "/teams/:teamId/presentation/confirm",
  writeRateLimit,
  validate({ params: teamIdParamSchema, body: presentationConfirmSchema }),
  async (req, res, next) => {
    try {
      const leader = req.currentUser!;
      const { teamId } = req.params as { teamId: string };
      const { storagePath, fileName, mimeType, sizeBytes } = req.body as {
        storagePath: string;
        fileName: string;
        mimeType: string;
        sizeBytes: number;
      };
      const bag: { team: TeamDoc | null } = { team: null };

      if (!isAllowedPresentationMime(mimeType)) {
        throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "Only PowerPoint files (.ppt, .pptx) are allowed.");
      }
      if (!storagePath.startsWith(`teams/${teamId}/presentation/`)) {
        throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "Invalid presentation path.");
      }

      const valid = await verifyPresentationFile(storagePath, MAX_PRESENTATION_BYTES);
      if (!valid) {
        throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "Uploaded presentation was not found or is invalid.");
      }

      await firestore.runTransaction(async (tx) => {
        const teamRef = teamsCollection.doc(teamId);
        const team = teamFromSnap(await tx.get(teamRef));
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }
        assertTeamLeader(leader, team, "Only the team leader can upload a presentation.");
        assertTeamMember(leader, team);
        if (!team.problemStatementId) {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "Select a problem statement before uploading a presentation.");
        }

        const now = FieldValue.serverTimestamp();
        const presentation = {
          storagePath,
          fileName,
          mimeType,
          sizeBytes,
          uploadedAt: now,
          uploadedBy: leader.email
        };

        if (team.presentation?.storagePath && team.presentation.storagePath !== storagePath) {
          void deletePresentationFile(team.presentation.storagePath);
        }

        tx.update(teamRef, {
          presentation,
          updatedAt: now
        });
        bag.team = { ...team, presentation: { ...presentation, uploadedAt: new Date() } };
      });

      if (bag.team) {
        seedTeamCache(bag.team);
        sendData(res, publicTeamLight(bag.team));
        void pushSquadToTeam(teamId, bag.team.memberEmails, bag.team);
      }
    } catch (error) {
      next(error);
    }
  }
);

teamsRouter.get(
  "/teams/:teamId/presentation/download-url",
  readRateLimit,
  validate({ params: teamIdParamSchema }),
  async (req, res, next) => {
    try {
      const user = req.currentUser!;
      const { teamId } = req.params as { teamId: string };

      const team = teamFromSnap(await teamsCollection.doc(teamId).get());
      if (!team) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
      }
      assertTeamMember(user, team);
      if (!team.presentation?.storagePath) {
        throw new HttpError(404, ERROR_CODES.NOT_FOUND, "No presentation has been uploaded yet.");
      }

      const downloadUrl = await createPresentationDownloadUrl(team.presentation.storagePath);
      sendData(res, {
        downloadUrl,
        fileName: team.presentation.fileName,
        mimeType: team.presentation.mimeType,
        sizeBytes: team.presentation.sizeBytes
      });
    } catch (error) {
      next(error);
    }
  }
);
