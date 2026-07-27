import { notificationsCollection, teamRequestsCollection, usersCollection } from "../utils/firestoreRefs.js";
import { getHydratedTeam, teamFromSnap, userFromSnap } from "../utils/firestoreLoaders.js";
import { publicTeam, publicUser, toIso } from "../utils/serializers.js";
import { teamsCollection } from "../utils/firestoreRefs.js";
import type { TeamRequestDoc } from "../types/models.js";

function requestFromSnap(snapshot: FirebaseFirestore.DocumentSnapshot): TeamRequestDoc | null {
  if (!snapshot.exists) return null;
  return { id: snapshot.id, ...(snapshot.data() as Omit<TeamRequestDoc, "id">) };
}

async function loadPendingRequestsForTeam(teamId: string) {
  const snapshot = await teamRequestsCollection
    .where("teamId", "==", teamId)
    .where("status", "==", "PENDING")
    .get();

  return Promise.all(
    snapshot.docs.map(async (doc) => {
      const request = requestFromSnap(doc)!;
      const requester = userFromSnap(await usersCollection.doc(request.fromEmail).get());
      return {
        id: request.id,
        teamId: request.teamId,
        fromEmail: request.fromEmail,
        status: request.status,
        name: requester?.name ?? request.fromEmail,
        createdAt: toIso(request.createdAt ?? null)
      };
    })
  );
}

/**
 * Full squad snapshot for one user — pushed over WebSocket.
 * Shape is consumed by frontend liveTeam mapper.
 */
export async function buildSquadSnapshot(email: string) {
  const normalized = String(email).trim().toLowerCase();
  const me = userFromSnap(await usersCollection.doc(normalized).get());
  if (!me) {
    return { me: null, team: null, pendingRequests: [], pendingJoin: null };
  }

  if (me.teamId) {
    const hydrated = await getHydratedTeam(me.teamId);
    const pendingRequests =
      me.role === "LEADER" && hydrated ? await loadPendingRequestsForTeam(me.teamId) : [];
    return {
      me: publicUser(me),
      team: hydrated ? publicTeam(hydrated) : null,
      pendingRequests,
      pendingJoin: null
    };
  }

  const pendingSnap = await teamRequestsCollection
    .where("fromEmail", "==", normalized)
    .where("status", "==", "PENDING")
    .limit(1)
    .get();

  if (pendingSnap.empty) {
    return {
      me: publicUser(me),
      team: null,
      pendingRequests: [],
      pendingJoin: null
    };
  }

  const request = requestFromSnap(pendingSnap.docs[0])!;
  const teamDoc = teamFromSnap(await teamsCollection.doc(request.teamId).get());
  const hydrated = teamDoc ? await getHydratedTeam(teamDoc.id) : null;

  return {
    me: publicUser(me),
    team: null,
    pendingRequests: [],
    pendingJoin: {
      request: {
        id: request.id,
        teamId: request.teamId,
        fromEmail: request.fromEmail,
        status: request.status,
        createdAt: toIso(request.createdAt ?? null)
      },
      team: hydrated
        ? publicTeam(hydrated)
        : teamDoc
          ? {
              id: teamDoc.id,
              teamCode: teamDoc.teamCode,
              name: teamDoc.name,
              status: teamDoc.status,
              state: "DRAFT",
              feedback: teamDoc.feedback,
              maxSize: teamDoc.maxSize,
              memberCount: teamDoc.memberEmails.length,
              submittedAt: null,
              reviewedAt: null,
              createdAt: null,
              leader: null,
              members: []
            }
          : null
    }
  };
}

export async function buildNotificationsSnapshot(email: string) {
  const normalized = String(email).trim().toLowerCase();
  const snapshot = await notificationsCollection
    .where("toEmail", "==", normalized)
    .limit(40)
    .get();

  const items = snapshot.docs.map((doc) => {
    const data = doc.data() as {
      type?: string;
      payload?: Record<string, unknown>;
      read?: boolean;
      createdAt?: FirebaseFirestore.Timestamp | Date | string | null;
      toEmail?: string;
    };
    return {
      id: doc.id,
      toEmail: data.toEmail ?? normalized,
      type: data.type ?? "UNKNOWN",
      payload: data.payload ?? {},
      read: Boolean(data.read),
      createdAt: toIso(data.createdAt ?? null)
    };
  });

  items.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  return items.slice(0, 30);
}
