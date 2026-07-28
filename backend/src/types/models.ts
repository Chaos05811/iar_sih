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

export type ProblemStatementDoc = {
  id: string;
  title: string;
  description: string;
  postedByEmail: string;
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
