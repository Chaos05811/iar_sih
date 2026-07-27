import { z } from "zod";
import { TEAM_STATES } from "../../config/constants.js";

export const adminTeamsQuerySchema = z.object({
  state: z.enum(TEAM_STATES).optional(),
  status: z.enum(TEAM_STATES).optional()
});

export const updateTeamStatusSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
  feedback: z.string().max(500).optional().nullable()
});

export const announcementSchema = z.object({
  title: z.string().min(3).max(120),
  body: z.string().min(5).max(2000)
});

export const adminTeamParamsSchema = z.object({
  id: z.string().min(1)
});

export const adminTeamIdParamsSchema = z.object({
  teamId: z.string().min(1)
});
