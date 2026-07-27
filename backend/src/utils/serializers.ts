import type { FirestoreDate, TeamDoc, TeamWithPeople, UserDoc } from "../types/models.js";
import type { TeamState } from "../config/constants.js";

export function toIso(value: FirestoreDate) {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  if ("toDate" in value) return value.toDate().toISOString();
  return null;
}

export function deriveTeamState(team: Pick<TeamDoc, "status" | "submittedAt">): TeamState {
  if (team.status === "APPROVED") return "APPROVED";
  if (team.status === "REJECTED") return "REJECTED";
  return team.submittedAt ? "PENDING" : "DRAFT";
}

export function publicUser(user: UserDoc) {
  return {
    id: user.email,
    name: user.name,
    email: user.email,
    sem: user.sem,
    dept: user.dept,
    gender: user.gender,
    role: user.role,
    teamId: user.teamId
  };
}

export function publicIndividual(user: UserDoc) {
  return {
    id: user.email,
    name: user.name,
    sem: user.sem,
    dept: user.dept,
    gender: user.gender
  };
}

export function publicTeam(team: TeamWithPeople) {
  return {
    id: team.id,
    teamCode: team.teamCode,
    name: team.name,
    status: team.status,
    state: team.state,
    feedback: team.feedback,
    maxSize: team.maxSize,
    memberCount: team.members.length,
    submittedAt: toIso(team.submittedAt),
    reviewedAt: toIso(team.reviewedAt),
    createdAt: toIso(team.createdAt),
    leader: publicUser(team.leader),
    members: team.members.map(publicUser)
  };
}

export function publicAnnouncement(announcement: {
  id: string;
  title: string;
  body: string;
  postedByEmail: string;
  createdAt?: FirestoreDate;
}) {
  return {
    id: announcement.id,
    title: announcement.title,
    body: announcement.body,
    postedByEmail: announcement.postedByEmail,
    createdAt: toIso(announcement.createdAt)
  };
}
