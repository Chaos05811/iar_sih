import { z } from "zod";
import { TEAM_STATES } from "../../config/constants.js";

export const listTeamsQuerySchema = z.object({
  state: z.enum(TEAM_STATES).optional(),
  status: z.enum(TEAM_STATES).optional(),
  hasVacancy: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value ? value === "true" : undefined))
});

export const createTeamSchema = z.object({
  name: z.string().min(2).max(100)
});

export const updateTeamNameSchema = z.object({
  name: z.string().trim().min(2).max(24)
});

export const joinTeamSchema = z.object({
  teamCode: z.string().min(4).max(20)
});

export const respondRequestSchema = z.object({
  decision: z.enum(["accept", "reject"])
});

export const idParamSchema = z.object({
  id: z.string().min(1)
});

export const teamIdParamSchema = z.object({
  teamId: z.string().min(1)
});

export const kickMemberParamsSchema = z.object({
  teamId: z.string().min(1),
  memberEmail: z.string().min(3).max(320)
});

export const selectProblemStatementSchema = z.object({
  problemStatementId: z.string().min(1).max(128)
});

export const presentationUploadUrlSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().positive().max(25 * 1024 * 1024)
});

export const presentationConfirmSchema = z.object({
  storagePath: z.string().min(1).max(512),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().positive().max(25 * 1024 * 1024)
});
