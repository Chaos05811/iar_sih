import { firestore } from "../config/firestore.js";
import { ALLOWED_SEMS } from "../config/constants.js";
import {
  notificationsCollection,
  teamRequestsCollection,
  teamsCollection,
  usersCollection
} from "../utils/firestoreRefs.js";
import { getHydratedTeam, hydrateTeam, teamFromSnap, userFromSnap } from "../utils/firestoreLoaders.js";
import { sanitizeStaleTeamChallengeSubmission } from "../utils/teamChallenge.js";
import { deriveTeamState, publicTeam, publicUser, toIso } from "../utils/serializers.js";
import type { TeamDoc, TeamRequestDoc, UserDoc } from "../types/models.js";

type MemberSummary = {
  email: string;
  name: string;
  agentCardId?: string | null;
};

type CachedSquad = {
  at: number;
  payload: SquadPayload;
};

export type SquadPayload = {
  me: ReturnType<typeof publicUser> | null;
  team: ReturnType<typeof publicTeam> | null | Record<string, unknown>;
  pendingRequests: Array<{
    id: string;
    teamId: string;
    fromEmail: string;
    status: string;
    name: string;
    createdAt: string | null;
  }>;
  pendingJoin: null | {
    request: {
      id: string;
      teamId: string;
      fromEmail: string;
      status: string;
      createdAt: string | null;
    };
    team: ReturnType<typeof publicTeam> | Record<string, unknown> | null;
  };
  partial?: boolean;
};

const CACHE_TTL_MS = 15_000;
const squadCache = new Map<string, CachedSquad>();
const teamCache = new Map<string, { at: number; team: TeamDoc; public: Record<string, unknown> }>();

/** Socket hint stubs use sem:0 — never treat those as the real profile. */
function resolveMeDoc(normalizedEmail: string, knownUser?: UserDoc | null): Promise<UserDoc | null> | UserDoc | null {
  if (
    knownUser &&
    knownUser.email === normalizedEmail &&
    (ALLOWED_SEMS as readonly number[]).includes(Number(knownUser.sem))
  ) {
    return knownUser;
  }
  return usersCollection
    .doc(normalizedEmail)
    .get()
    .then((snap) => userFromSnap(snap));
}

function requestFromSnap(snapshot: FirebaseFirestore.DocumentSnapshot): TeamRequestDoc | null {
  if (!snapshot.exists) return null;
  return { id: snapshot.id, ...(snapshot.data() as Omit<TeamRequestDoc, "id">) };
}

function memberSummariesFromTeam(team: TeamDoc & { memberSummaries?: MemberSummary[] }): MemberSummary[] {
  if (Array.isArray(team.memberSummaries) && team.memberSummaries.length) {
    return team.memberSummaries;
  }
  return (team.memberEmails || []).map((email) => ({
    email,
    name: email,
    agentCardId: null
  }));
}

function basicPublicTeam(team: TeamDoc & { memberSummaries?: MemberSummary[] }) {
  const summaries = memberSummariesFromTeam(team);
  const members = summaries.map((m) => ({
    id: m.email,
    name: m.name || m.email,
    email: m.email,
    sem: 0,
    branch: "",
    dept: "",
    gender: "",
    phone_no: "",
    agentCardId: m.agentCardId ?? null,
    role: m.email === team.leaderEmail ? "LEADER" : "MEMBER",
    teamId: team.id
  }));
  const leader = members.find((m) => m.email === team.leaderEmail) || members[0] || {
    id: team.leaderEmail,
    name: team.leaderEmail,
    email: team.leaderEmail,
    sem: 0,
    branch: "",
    dept: "",
    gender: "",
    phone_no: "",
    agentCardId: null,
    role: "LEADER",
    teamId: team.id
  };

  return {
    id: team.id,
    teamCode: team.teamCode,
    name: team.name,
    status: team.status,
    state: deriveTeamState(team),
    feedback: team.feedback,
    maxSize: team.maxSize,
    memberCount: members.length,
    submittedAt: toIso(team.submittedAt),
    reviewedAt: toIso(team.reviewedAt),
    createdAt: toIso(team.createdAt ?? null),
    leader,
    members
  };
}

/** Invalidate after mutations so next push rebuilds. */
export function invalidateSquadCache(emails: string[] = [], teamIds: string[] = []) {
  for (const email of emails) {
    squadCache.delete(String(email).trim().toLowerCase());
  }
  for (const teamId of teamIds) {
    teamCache.delete(teamId);
  }
}

export function invalidateAllSquadCache() {
  squadCache.clear();
  teamCache.clear();
}

/** Seed team cache after a write so push skips an extra Firestore read. */
export function seedTeamCache(team: TeamDoc & { memberSummaries?: MemberSummary[] }) {
  if (!team?.id) return;
  teamCache.set(team.id, {
    at: Date.now(),
    team,
    public: basicPublicTeam(team)
  });
}

async function loadTeamDoc(teamId: string): Promise<(TeamDoc & { memberSummaries?: MemberSummary[] }) | null> {
  const cached = teamCache.get(teamId);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.team as TeamDoc & { memberSummaries?: MemberSummary[] };
  }
  const snap = await teamsCollection.doc(teamId).get();
  const team = teamFromSnap(snap) as (TeamDoc & { memberSummaries?: MemberSummary[] }) | null;
  if (team) {
    const data = snap.data() as { memberSummaries?: MemberSummary[] } | undefined;
    if (data?.memberSummaries) {
      (team as TeamDoc & { memberSummaries?: MemberSummary[] }).memberSummaries = data.memberSummaries;
    }
    teamCache.set(teamId, { at: Date.now(), team, public: basicPublicTeam(team) });
  }
  return team;
}

/**
 * Fast path: 0–1 Firestore reads (team doc only if teamId known from socket auth user).
 * Members rendered from denormalized summaries or emails.
 */
export async function buildBasicSquadSnapshot(
  email: string,
  knownUser?: UserDoc | null
): Promise<SquadPayload> {
  const normalized = String(email).trim().toLowerCase();
  const meDoc = await resolveMeDoc(normalized, knownUser);

  if (!meDoc) {
    return { me: null, team: null, pendingRequests: [], pendingJoin: null, partial: true };
  }

  const me = publicUser(meDoc);

  if (meDoc.teamId) {
    const team = await loadTeamDoc(meDoc.teamId);
    return {
      me,
      team: team ? basicPublicTeam(team) : null,
      pendingRequests: [],
      pendingJoin: null,
      partial: true
    };
  }

  // Pending join: one cheap query; team doc only (no hydrate)
  const pendingSnap = await teamRequestsCollection
    .where("fromEmail", "==", normalized)
    .where("status", "==", "PENDING")
    .limit(1)
    .get();

  if (pendingSnap.empty) {
    return { me, team: null, pendingRequests: [], pendingJoin: null, partial: true };
  }

  const request = requestFromSnap(pendingSnap.docs[0])!;
  const team = await loadTeamDoc(request.teamId);

  return {
    me,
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
      team: team ? basicPublicTeam(team) : null
    },
    partial: true
  };
}

async function loadPendingRequestsForTeam(teamId: string) {
  const snapshot = await teamRequestsCollection
    .where("teamId", "==", teamId)
    .where("status", "==", "PENDING")
    .get();

  if (snapshot.empty) return [];

  const emails = snapshot.docs
    .map((d) => String(d.data().fromEmail || "").toLowerCase())
    .filter(Boolean);
  const uniqueEmails = [...new Set(emails)];
  const refs = uniqueEmails.map((e) => usersCollection.doc(e));
  const snaps = refs.length ? await firestore.getAll(...refs) : [];
  const byEmail = new Map(
    snaps.map((s) => {
      const u = userFromSnap(s);
      return [u?.email || s.id, u] as const;
    })
  );

  return snapshot.docs.map((doc) => {
    const request = requestFromSnap(doc)!;
    const requester = byEmail.get(request.fromEmail);
    return {
      id: request.id,
      teamId: request.teamId,
      fromEmail: request.fromEmail,
      status: request.status,
      name: requester?.name ?? request.fromEmail,
      createdAt: toIso(request.createdAt ?? null)
    };
  });
}

/**
 * Full snapshot with batched member reads. Uses short TTL cache.
 */
export async function buildSquadSnapshot(
  email: string,
  knownUser?: UserDoc | null
): Promise<SquadPayload> {
  const normalized = String(email).trim().toLowerCase();
  const cached = squadCache.get(normalized);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS && !cached.payload.partial) {
    return cached.payload;
  }

  const meDoc = await resolveMeDoc(normalized, knownUser);

  if (!meDoc) {
    const empty: SquadPayload = { me: null, team: null, pendingRequests: [], pendingJoin: null };
    return empty;
  }

  if (meDoc.teamId) {
    const teamSnap = await teamsCollection.doc(meDoc.teamId).get();
    const teamDoc = teamFromSnap(teamSnap);
    const sanitizedDoc = teamDoc ? await sanitizeStaleTeamChallengeSubmission(teamDoc) : null;
    const hydrated = sanitizedDoc ? await hydrateTeam(sanitizedDoc) : null;
    const pendingRequests =
      meDoc.role === "LEADER" && hydrated ? await loadPendingRequestsForTeam(meDoc.teamId) : [];

    // Refresh denormalized summaries cache for fast path
    if (hydrated) {
      const withSummaries = {
        ...hydrated,
        memberSummaries: hydrated.members.map((m) => ({
          email: m.email,
          name: m.name,
          agentCardId: m.agentCardId ?? null
        }))
      };
      teamCache.set(meDoc.teamId, {
        at: Date.now(),
        team: withSummaries,
        public: basicPublicTeam(withSummaries)
      });
    }

    const payload: SquadPayload = {
      me: publicUser(meDoc),
      team: hydrated ? publicTeam(hydrated) : null,
      pendingRequests,
      pendingJoin: null,
      partial: false
    };
    squadCache.set(normalized, { at: Date.now(), payload });
    return payload;
  }

  const pendingSnap = await teamRequestsCollection
    .where("fromEmail", "==", normalized)
    .where("status", "==", "PENDING")
    .limit(1)
    .get();

  if (pendingSnap.empty) {
    const payload: SquadPayload = {
      me: publicUser(meDoc),
      team: null,
      pendingRequests: [],
      pendingJoin: null,
      partial: false
    };
    squadCache.set(normalized, { at: Date.now(), payload });
    return payload;
  }

  const request = requestFromSnap(pendingSnap.docs[0])!;
  const hydrated = await getHydratedTeam(request.teamId);
  const teamDoc = hydrated || (await loadTeamDoc(request.teamId));

  const payload: SquadPayload = {
    me: publicUser(meDoc),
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
          ? basicPublicTeam(teamDoc)
          : null
    },
    partial: false
  };
  squadCache.set(normalized, { at: Date.now(), payload });
  return payload;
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
