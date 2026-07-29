import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { ERROR_CODES, TEAM_MAX_SIZE, type TeamState } from "../../config/constants.js";
import { firestore } from "../../config/firestore.js";
import { invalidateUser, invalidateUsers, setCachedUser } from "../../cache/authCache.js";
import {
  getCachedApprovedTeams,
  getCachedTeamsList,
  invalidateDirectoryCaches,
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
  teamCodesCollection,
  teamRequestsCollection,
  teamsCollection,
  usersCollection
} from "../../utils/firestoreRefs.js";
import { getHydratedTeam, teamFromSnap, userFromSnap } from "../../utils/firestoreLoaders.js";
import { deriveTeamState, publicTeam, publicTeamLight } from "../../utils/serializers.js";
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
import type { TeamDoc, TeamRequestDoc, UserDoc } from "../../types/models.js";
import {
  createTeamSchema,
  idParamSchema,
  joinTeamSchema,
  kickMemberParamsSchema,
  listTeamsQuerySchema,
  respondRequestSchema,
  teamIdParamSchema,
  updateTeamNameSchema
} from "./teams.validation.js";

export const teamsRouter = Router();

teamsRouter.use(authMiddleware, requireUser);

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

teamsRouter.get("/teams/mine", readRateLimit, async (req, res, next) => {
  try {
    const user = req.currentUser!;
    if (!user.teamId) {
      sendData(res, null);
      return;
    }
    const hydrated = await getHydratedTeam(user.teamId);
    if (!hydrated) {
      sendData(res, null);
      return;
    }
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
      const cached = getCachedApprovedTeams<ReturnType<typeof publicTeamLight>[]>();
      if (cached) {
        sendData(res, cached);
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

    const payload = teams
      .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
      .map(publicTeamLight);

    if (requestedState === "APPROVED" && !query.hasVacancy) {
      setCachedApprovedTeams(payload);
    } else {
      setCachedTeamsList(cacheKey, payload);
    }

    sendData(res, payload);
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

          tx.update(teamRef, {
            memberEmails: nextEmails,
            memberSummaries: nextSummaries,
            memberCount: nextEmails.length,
            updatedAt: now
          });
          tx.update(requesterRef, {
            role: "MEMBER",
            teamId: team.id,
            updatedAt: now
          });

          bag.team = {
            ...team,
            memberEmails: nextEmails,
            memberSummaries: nextSummaries,
            memberCount: nextEmails.length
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

        if (team.submittedAt && !team.status) {
          teamUpdate.submittedAt = null;
          teamUpdate.status = null;
          teamUpdate.feedback = null;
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
          submittedAt: team.submittedAt && !team.status ? null : team.submittedAt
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
