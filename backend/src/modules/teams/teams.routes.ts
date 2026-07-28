import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { ERROR_CODES, TEAM_MAX_SIZE, type TeamState } from "../../config/constants.js";
import { firestore } from "../../config/firestore.js";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { HttpError } from "../../utils/httpError.js";
import { sendData } from "../../utils/apiResponse.js";
import {
  normalizeTeamCode,
  notificationsCollection,
  teamCodesCollection,
  teamRequestsCollection,
  teamsCollection,
  usersCollection
} from "../../utils/firestoreRefs.js";
import { getHydratedTeam, hydrateTeam, teamFromSnap, userFromSnap } from "../../utils/firestoreLoaders.js";
import { deriveTeamState, publicTeam } from "../../utils/serializers.js";
import { reserveUniqueTeamCode } from "../../utils/teamCodes.js";
import { emailJoinDecision, emailJoinRequest } from "../../services/emailService.js";
import { pushLiveBundle, pushSquadToTeam, pushSquadToUser } from "../../realtime/broadcast.js";
import type { TeamDoc, TeamRequestDoc } from "../../types/models.js";
import {
  createTeamSchema,
  idParamSchema,
  joinTeamSchema,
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

teamsRouter.get("/teams/mine", async (req, res, next) => {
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

teamsRouter.get("/teams/requests/mine", async (req, res, next) => {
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

teamsRouter.get("/teams/:teamId/requests", validate({ params: teamIdParamSchema }), async (req, res, next) => {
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

    const requests = await Promise.all(
      snapshot.docs.map(async (doc) => {
        const request = requestFromSnap(doc)!;
        const requester = userFromSnap(await usersCollection.doc(request.fromEmail).get());
        return {
          id: request.id,
          teamId: request.teamId,
          fromEmail: request.fromEmail,
          status: request.status,
          name: requester?.name ?? request.fromEmail,
          createdAt: request.createdAt ?? null
        };
      })
    );

    sendData(res, requests);
  } catch (error) {
    next(error);
  }
});

teamsRouter.get("/teams", validate({ query: listTeamsQuerySchema }), async (req, res, next) => {
  try {
    const query = req.query as unknown as { state?: TeamState; status?: TeamState; hasVacancy?: boolean };
    const requestedState = query.state ?? query.status;
    const snapshot = await teamsCollection.get();
    const teams = snapshot.docs.map(teamFromSnap).filter((team): team is TeamDoc => Boolean(team));
    const filtered = teams.filter((team) => filterByState(team, requestedState));
    const vacancyFiltered = query.hasVacancy
      ? filtered.filter((team) => team.memberEmails.length < team.maxSize)
      : filtered;
    const hydrated = await Promise.all(vacancyFiltered.map((team) => hydrateTeam(team)));

    sendData(
      res,
      hydrated
        .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
        .map(publicTeam)
    );
  } catch (error) {
    next(error);
  }
});

teamsRouter.post("/teams", validate({ body: createTeamSchema }), async (req, res, next) => {
  try {
    const email = req.currentUser!.email;
    const teamId = teamsCollection.doc().id;
    const teamRef = teamsCollection.doc(teamId);
    let reservedCode = "";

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
      reservedCode = await reserveUniqueTeamCode(tx, teamId, now);
      tx.create(teamRef, {
        id: teamId,
        teamCode: reservedCode,
        name: req.body.name,
        leaderEmail: email,
        memberEmails: [email],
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
      });
      tx.update(userRef, {
        role: "LEADER",
        teamId,
        updatedAt: now
      });
    });

    const hydrated = await getHydratedTeam(teamId);
    sendData(res, publicTeam(hydrated!), 201);
    void pushLiveBundle([email]);
  } catch (error) {
    next(error);
  }
});

teamsRouter.post("/teams/join", validate({ body: joinTeamSchema }), async (req, res, next) => {
  try {
    const fromEmail = req.currentUser!.email;
    let requestId = "";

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

      if (team.memberEmails.length >= team.maxSize) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "This team is already full.");
      }

      if (team.memberEmails.includes(fromEmail)) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "You are already a member of this team.");
      }

      const duplicateRequest = await tx.get(
        teamRequestsCollection
          .where("fromEmail", "==", fromEmail)
          .where("status", "==", "PENDING")
          .limit(1)
      );
      if (!duplicateRequest.empty) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, "You already have a pending join request.");
      }

      const requestRef = teamRequestsCollection.doc();
      requestId = requestRef.id;
      const notificationRef = notificationsCollection.doc();
      const now = FieldValue.serverTimestamp();

      tx.create(requestRef, {
        id: requestId,
        teamId,
        fromEmail,
        status: "PENDING",
        createdAt: now,
        updatedAt: now
      });
      tx.create(notificationRef, {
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

    const request = requestFromSnap(await teamRequestsCollection.doc(requestId).get());
    const team = teamFromSnap(await teamsCollection.doc(request!.teamId).get());
    const requester = req.currentUser!;
    if (team) {
      void emailJoinRequest(team.leaderEmail, requester.name, team.name, team.teamCode).catch(() => undefined);
      void pushLiveBundle([fromEmail, team.leaderEmail]);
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
  validate({ params: idParamSchema, body: respondRequestSchema }),
  async (req, res, next) => {
    try {
      const leader = req.currentUser!;
      let requestId = "";

      await firestore.runTransaction(async (tx) => {
        if (leader.role !== "LEADER") {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "Only team leaders can respond to join requests.");
        }

        const { id } = req.params as { id: string };
        requestId = id;
        const requestRef = teamRequestsCollection.doc(id);
        const request = requestFromSnap(await tx.get(requestRef));
        if (!request) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Join request was not found.");
        }

        if (request.status !== "PENDING") {
          throw new HttpError(409, ERROR_CODES.CONFLICT, "This join request has already been handled.");
        }

        const teamRef = teamsCollection.doc(request.teamId);
        const team = teamFromSnap(await tx.get(teamRef));
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }

        if (team.leaderEmail !== leader.email) {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "You can only manage requests for your team.");
        }

        const requesterRef = usersCollection.doc(request.fromEmail);
        const requester = userFromSnap(await tx.get(requesterRef));
        if (!requester) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Requester was not found.");
        }

        const accepted = req.body.decision === "accept";
        const now = FieldValue.serverTimestamp();

        if (accepted) {
          if (requester.teamId) {
            throw new HttpError(409, ERROR_CODES.CONFLICT, "Requester already belongs to a team.");
          }
          if (team.memberEmails.length >= team.maxSize) {
            throw new HttpError(409, ERROR_CODES.CONFLICT, "This team is already full.");
          }

          tx.update(teamRef, {
            memberEmails: [...team.memberEmails, request.fromEmail],
            memberSummaries: [
              ...(((team as { memberSummaries?: Array<{ email: string; name: string; agentCardId: string | null }> })
                .memberSummaries) ||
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
            ],
            updatedAt: now
          });
          tx.update(requesterRef, {
            role: "MEMBER",
            teamId: team.id,
            updatedAt: now
          });
        }

        tx.update(requestRef, {
          status: accepted ? "ACCEPTED" : "REJECTED",
          updatedAt: now
        });
        tx.create(notificationsCollection.doc(), {
          toEmail: request.fromEmail,
          type: accepted ? "JOIN_ACCEPTED" : "JOIN_REJECTED",
          payload: {
            teamId: team.id,
            teamName: team.name
          },
          read: false,
          createdAt: now
        });
      });

      const request = requestFromSnap(await teamRequestsCollection.doc(requestId).get());
      if (request) {
        const team = teamFromSnap(await teamsCollection.doc(request.teamId).get());
        if (team) {
          void emailJoinDecision(
            request.fromEmail,
            req.body.decision === "accept" ? "accept" : "reject",
            team.name
          ).catch(() => undefined);
          void pushSquadToTeam(team.id, [request.fromEmail, leader.email]);
          void pushLiveBundle([request.fromEmail, leader.email]);
        } else {
          void pushLiveBundle([request.fromEmail, leader.email]);
        }
      }
      sendData(res, request);
    } catch (error) {
      next(error);
    }
  }
);

teamsRouter.post("/teams/requests/:id/cancel", validate({ params: idParamSchema }), async (req, res, next) => {
  try {
    const fromEmail = req.currentUser!.email;
    const { id } = req.params as { id: string };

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

      tx.update(requestRef, {
        status: "CANCELLED",
        updatedAt: FieldValue.serverTimestamp()
      });
    });

    const request = requestFromSnap(await teamRequestsCollection.doc(id).get());
    if (request) {
      const team = teamFromSnap(await teamsCollection.doc(request.teamId).get());
      if (team) {
        void pushLiveBundle([fromEmail, team.leaderEmail]);
      } else {
        void pushLiveBundle([fromEmail]);
      }
    } else {
      void pushSquadToUser(fromEmail);
    }
    sendData(res, request);
  } catch (error) {
    next(error);
  }
});

teamsRouter.patch(
  "/teams/:teamId",
  validate({ params: teamIdParamSchema, body: updateTeamNameSchema }),
  async (req, res, next) => {
    try {
      const leader = req.currentUser!;
      const { teamId } = req.params as { teamId: string };
      const name = req.body.name.trim();

      await firestore.runTransaction(async (tx) => {
        const teamRef = teamsCollection.doc(teamId);
        const team = teamFromSnap(await tx.get(teamRef));
        if (!team) {
          throw new HttpError(404, ERROR_CODES.NOT_FOUND, "Team was not found.");
        }
        if (team.leaderEmail !== leader.email) {
          throw new HttpError(403, ERROR_CODES.FORBIDDEN, "Only the team leader can rename the team.");
        }

        tx.update(teamRef, {
          name,
          updatedAt: FieldValue.serverTimestamp()
        });
      });

      const hydrated = await getHydratedTeam(teamId);
      sendData(res, publicTeam(hydrated!));
      void pushSquadToTeam(teamId, hydrated?.memberEmails ?? [leader.email]);
      void pushLiveBundle(hydrated?.memberEmails ?? [leader.email]);
    } catch (error) {
      next(error);
    }
  }
);

teamsRouter.post("/teams/:teamId/submit", validate({ params: teamIdParamSchema }), async (req, res, next) => {
  try {
    const leader = req.currentUser!;
    const { teamId } = req.params as { teamId: string };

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

      if (team.memberEmails.length !== TEAM_MAX_SIZE) {
        throw new HttpError(409, ERROR_CODES.CONFLICT, `Team must have all ${TEAM_MAX_SIZE} members before submission.`);
      }

      tx.update(teamRef, {
        status: null,
        feedback: null,
        submittedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    });

    const hydrated = await getHydratedTeam(teamId);
    sendData(res, publicTeam(hydrated!));
    void pushSquadToTeam(teamId, [leader.email]);
    void pushLiveBundle(hydrated?.memberEmails ?? [leader.email]);
  } catch (error) {
    next(error);
  }
});
