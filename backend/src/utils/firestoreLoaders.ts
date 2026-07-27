import type { DocumentSnapshot, QueryDocumentSnapshot, Transaction } from "firebase-admin/firestore";
import type { TeamDoc, TeamWithPeople, UserDoc } from "../types/models.js";
import { deriveTeamState } from "./serializers.js";
import { teamsCollection, usersCollection } from "./firestoreRefs.js";

export function userFromSnap(snapshot: DocumentSnapshot | QueryDocumentSnapshot): UserDoc | null {
  if (!snapshot.exists) return null;
  const data = snapshot.data() as Omit<UserDoc, "id"> & { dept?: string };
  const branch = data.branch || data.dept || "";
  return {
    ...data,
    id: snapshot.id,
    email: data.email ?? snapshot.id,
    branch,
    phone_no: data.phone_no ?? "",
    agentCardId: data.agentCardId ?? null,
    teamId: data.teamId ?? null
  };
}

export function teamFromSnap(snapshot: DocumentSnapshot | QueryDocumentSnapshot): TeamDoc | null {
  if (!snapshot.exists) return null;
  const data = snapshot.data() as Omit<TeamDoc, "id">;
  return {
    ...data,
    id: snapshot.id,
    status: data.status ?? null,
    feedback: data.feedback ?? null,
    submittedAt: data.submittedAt ?? null,
    reviewedAt: data.reviewedAt ?? null,
    memberEmails: data.memberEmails ?? []
  };
}

export async function hydrateTeam(team: TeamDoc, tx?: Transaction): Promise<TeamWithPeople> {
  const userRefs = Array.from(new Set([team.leaderEmail, ...team.memberEmails])).map((email) =>
    usersCollection.doc(email)
  );
  const snaps = tx ? await Promise.all(userRefs.map((ref) => tx.get(ref))) : await Promise.all(userRefs.map((ref) => ref.get()));
  const users = snaps.map(userFromSnap).filter((user): user is UserDoc => Boolean(user));
  const leader = users.find((user) => user.email === team.leaderEmail);

  if (!leader) {
    throw new Error(`Leader ${team.leaderEmail} was not found for team ${team.id}.`);
  }

  return {
    ...team,
    state: deriveTeamState(team),
    leader,
    members: team.memberEmails
      .map((email) => users.find((user) => user.email === email))
      .filter((user): user is UserDoc => Boolean(user))
  };
}

export async function getHydratedTeam(teamId: string, tx?: Transaction) {
  const ref = teamsCollection.doc(teamId);
  const snap = tx ? await tx.get(ref) : await ref.get();
  const team = teamFromSnap(snap);
  if (!team) return null;
  return hydrateTeam(team, tx);
}
