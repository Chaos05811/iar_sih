export const TEAM_MAX_SIZE = 6;
export const ALLOWED_EMAIL_DOMAIN = "@iar.ac.in";
export const IAR_EMAIL_ERROR = "Only Institute of Advanced Research (@iar.ac.in) email addresses are allowed.";

export const ROLES = ["LEADER", "MEMBER", "INDIVIDUAL", "ADMIN"] as const;
export const TEAM_STATUSES = ["APPROVED", "REJECTED"] as const;
export const TEAM_STATES = ["DRAFT", "PENDING", "APPROVED", "REJECTED"] as const;
export const REQUEST_STATUSES = ["PENDING", "ACCEPTED", "REJECTED", "CANCELLED"] as const;

export type Role = (typeof ROLES)[number];
export type TeamStatus = (typeof TEAM_STATUSES)[number];
export type TeamState = (typeof TEAM_STATES)[number];
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  INTERNAL: "INTERNAL"
} as const;
