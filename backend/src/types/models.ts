import type { Timestamp } from "firebase-admin/firestore";
import type { RequestStatus, Role, TeamState, TeamStatus } from "../config/constants.js";

export type FirestoreDate = Timestamp | Date | string | null | undefined;

export type UserDoc = {
  id: string;
  email: string;
  firebaseUid: string;
  name: string;
  sem: number;
  branch: string;
  /** @deprecated use branch — kept for reading legacy seed docs */
  dept?: string;
  gender: string;
  phone_no: string;
  agentCardId: string | null;
  role: Role;
  teamId: string | null;
  createdAt?: FirestoreDate;
  updatedAt?: FirestoreDate;
};

export type TeamDoc = {
  id: string;
  teamCode: string;
  name: string;
  leaderEmail: string;
  memberEmails: string[];
  /** Denormalized count — kept in sync on create/accept/kick */
  memberCount?: number;
  /** Sprint score — defaults to 0 until admin sets it */
  score?: number;
  /** Declared Results Podium winner (admin) */
  isWinner?: boolean;
  /** Denormalized roster for fast WebSocket basic snapshots */
  memberSummaries?: Array<{
    email: string;
    name: string;
    agentCardId?: string | null;
  }>;
  maxSize: number;
  status: TeamStatus | null;
  feedback: string | null;
  submittedAt: FirestoreDate;
  reviewedAt: FirestoreDate;
  createdAt?: FirestoreDate;
  updatedAt?: FirestoreDate;
  /** Leader-selected challenge problem statement */
  problemStatementId?: string | null;
  /** Display number (#01, #02…) at time of selection */
  problemStatementNumber?: number | null;
  problemStatementSelectedAt?: FirestoreDate;
  /** Team presentation upload (PPT) — leader only */
  presentation?: {
    storagePath: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    uploadedAt?: FirestoreDate;
    uploadedBy?: string;
  } | null;
};

export type TeamRequestDoc = {
  id: string;
  teamId: string;
  fromEmail: string;
  status: RequestStatus;
  createdAt?: FirestoreDate;
  updatedAt?: FirestoreDate;
};

export type AnnouncementDoc = {
  id: string;
  title: string;
  body: string;
  postedByEmail: string;
  sendEmail?: boolean;
  emailSentAt?: FirestoreDate;
  createdAt?: FirestoreDate;
};

export type ThemeCategory = "HARDWARE" | "SOFTWARE" | "MISC";

export type ThemeDoc = {
  id: string;
  name: string;
  /** Optional short overview shown with the theme (required for MISC — the brief itself) */
  description?: string;
  /** Top-level category on Challenges */
  category: ThemeCategory;
  /** DRAFT = admin only; LIVE = visible on Challenges */
  status?: "DRAFT" | "LIVE";
  sortOrder?: number;
  postedByEmail: string;
  publishedAt?: FirestoreDate;
  createdAt?: FirestoreDate;
};

export type ProblemStatementDoc = {
  id: string;
  /** Durable human-readable ID, e.g. PS-HW-001 — shown to students & admin */
  code?: string;
  title: string;
  description: string;
  postedByEmail: string;
  /** Parent theme — required for new statements */
  themeId?: string | null;
  /** DRAFT = admin only; LIVE = visible on Challenges */
  status?: "DRAFT" | "LIVE";
  publishedAt?: FirestoreDate;
  createdAt?: FirestoreDate;
};

export type AgentLockDoc = {
  email: string;
  claimedAt?: FirestoreDate;
};

export type PublicTeam = ReturnType<typeof import("../utils/serializers.js").publicTeam>;

export type TeamWithPeople = TeamDoc & {
  leader: UserDoc;
  members: UserDoc[];
  state: TeamState;
};
