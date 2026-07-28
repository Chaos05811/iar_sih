import type { AnnouncementDoc, FirestoreDate, TeamDoc, TeamWithPeople, UserDoc } from "../types/models.js";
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

export function normalizeTeamScore(score: unknown) {
  if (typeof score !== "number" || !Number.isFinite(score)) return 0;
  return Math.max(0, Math.floor(score));
}

export function formatTeamScore(score: unknown) {
  return String(normalizeTeamScore(score)).padStart(2, "0");
}

export function userBranch(user: UserDoc) {
  return user.branch || user.dept || "";
}

export function publicUser(user: UserDoc) {
  const branch = userBranch(user);
  return {
    id: user.email,
    name: user.name,
    email: user.email,
    sem: user.sem,
    branch,
    dept: branch,
    gender: user.gender,
    phone_no: user.phone_no ?? "",
    agentCardId: user.agentCardId ?? null,
    role: user.role,
    teamId: user.teamId
  };
}

export function publicIndividual(user: UserDoc) {
  const branch = userBranch(user);
  return {
    id: user.email,
    name: user.name,
    email: user.email,
    sem: user.sem,
    branch,
    dept: branch,
    gender: user.gender,
    phone_no: user.phone_no ?? "",
    agentCardId: user.agentCardId ?? null,
    role: user.role,
    teamId: user.teamId
  };
}

export function publicAdminUser(user: UserDoc) {
  return {
    ...publicIndividual(user),
    createdAt: toIso(user.createdAt),
    updatedAt: toIso(user.updatedAt)
  };
}

export function publicTeam(team: TeamWithPeople) {
  const score = normalizeTeamScore(team.score);
  return {
    id: team.id,
    teamCode: team.teamCode,
    name: team.name,
    score,
    scoreLabel: formatTeamScore(score),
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

export function publicAnnouncement(announcement: AnnouncementDoc) {
  return {
    id: announcement.id,
    title: announcement.title,
    body: announcement.body,
    postedByEmail: announcement.postedByEmail,
    sendEmail: Boolean(announcement.sendEmail),
    emailSentAt: toIso(announcement.emailSentAt),
    createdAt: toIso(announcement.createdAt)
  };
}
