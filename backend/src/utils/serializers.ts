import type {
  AnnouncementDoc,
  FirestoreDate,
  ProblemStatementDoc,
  TeamDoc,
  TeamWithPeople,
  ThemeDoc,
  UserDoc
} from "../types/models.js";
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

function publicTeamChallengeFields(
  team: Pick<
    TeamDoc,
    "problemStatementId" | "problemStatementNumber" | "problemStatementSelectedAt" | "presentation"
  >
) {
  return {
    problemStatementId: team.problemStatementId ?? null,
    problemStatementNumber:
      typeof team.problemStatementNumber === "number" && team.problemStatementNumber > 0
        ? team.problemStatementNumber
        : null,
    problemStatementSelectedAt: toIso(team.problemStatementSelectedAt),
    presentation: team.presentation
      ? {
          fileName: team.presentation.fileName,
          mimeType: team.presentation.mimeType,
          sizeBytes: team.presentation.sizeBytes,
          uploadedAt: toIso(team.presentation.uploadedAt),
          uploadedBy: team.presentation.uploadedBy ?? null
        }
      : null
  };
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
    isWinner: Boolean(team.isWinner),
    status: team.status,
    state: team.state,
    feedback: team.feedback,
    maxSize: team.maxSize,
    memberCount: team.members.length,
    submittedAt: toIso(team.submittedAt),
    reviewedAt: toIso(team.reviewedAt),
    createdAt: toIso(team.createdAt),
    leader: publicUser(team.leader),
    members: team.members.map(publicUser),
    ...publicTeamChallengeFields(team)
  };
}

/** Lightweight team card — no per-member Firestore reads. */
export function publicTeamLight(team: TeamDoc) {
  const score = normalizeTeamScore(team.score);
  const summaries =
    team.memberSummaries && team.memberSummaries.length
      ? team.memberSummaries
      : (team.memberEmails || []).map((email) => ({
          email,
          name: email,
          agentCardId: null as string | null
        }));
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
    role: m.email === team.leaderEmail ? ("LEADER" as const) : ("MEMBER" as const),
    teamId: team.id
  }));
  const leader =
    members.find((m) => m.email === team.leaderEmail) ||
    members[0] ||
    ({
      id: team.leaderEmail,
      name: team.leaderEmail,
      email: team.leaderEmail,
      sem: 0,
      branch: "",
      dept: "",
      gender: "",
      phone_no: "",
      agentCardId: null,
      role: "LEADER" as const,
      teamId: team.id
    } as const);

  return {
    id: team.id,
    teamCode: team.teamCode,
    name: team.name,
    score,
    scoreLabel: formatTeamScore(score),
    isWinner: Boolean(team.isWinner),
    status: team.status,
    state: deriveTeamState(team),
    feedback: team.feedback,
    maxSize: team.maxSize,
    memberCount: team.memberCount ?? members.length,
    submittedAt: toIso(team.submittedAt),
    reviewedAt: toIso(team.reviewedAt),
    createdAt: toIso(team.createdAt),
    leader,
    members,
    ...publicTeamChallengeFields(team)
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

export function publicProblemStatement(ps: ProblemStatementDoc) {
  const status = ps.status === "DRAFT" ? "DRAFT" : "LIVE";
  const code = typeof ps.code === "string" && ps.code.trim() ? ps.code.trim().toUpperCase() : null;
  return {
    id: ps.id,
    code,
    title: ps.title,
    description: ps.description,
    postedByEmail: ps.postedByEmail,
    themeId: ps.themeId ?? null,
    status,
    publishedAt: toIso(ps.publishedAt),
    createdAt: toIso(ps.createdAt)
  };
}

export function isProblemStatementLive(ps: ProblemStatementDoc) {
  return ps.status !== "DRAFT";
}

export function publicTheme(theme: ThemeDoc) {
  const status = theme.status === "DRAFT" ? "DRAFT" : "LIVE";
  const category =
    theme.category === "SOFTWARE"
      ? "SOFTWARE"
      : theme.category === "MISC"
        ? "MISC"
        : "HARDWARE";
  return {
    id: theme.id,
    name: theme.name,
    description: typeof theme.description === "string" ? theme.description : "",
    category,
    /** MISC themes are selected directly as the brief (no nested PS UI). */
    isDirectBrief: category === "MISC",
    status,
    sortOrder: typeof theme.sortOrder === "number" ? theme.sortOrder : 0,
    postedByEmail: theme.postedByEmail,
    publishedAt: toIso(theme.publishedAt),
    createdAt: toIso(theme.createdAt)
  };
}

export function isThemeLive(theme: ThemeDoc) {
  return theme.status !== "DRAFT";
}
