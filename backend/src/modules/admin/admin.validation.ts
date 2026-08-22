import { z } from "zod";
import { ROLES, TEAM_STATES } from "../../config/constants.js";

export const adminTeamsQuerySchema = z.object({
  state: z.enum(TEAM_STATES).optional(),
  status: z.enum(TEAM_STATES).optional()
});

export const adminUsersQuerySchema = z.object({
  role: z.enum(ROLES).optional(),
  q: z.string().max(120).optional()
});

export const updateTeamStatusSchema = z
  .object({
    status: z.enum(["APPROVED", "REJECTED"]),
    feedback: z.string().max(500).optional().nullable()
  })
  .superRefine((data, ctx) => {
    if (data.status === "REJECTED") {
      const feedback = String(data.feedback || "").trim();
      if (feedback.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Feedback is required when rejecting a team (at least 5 characters).",
          path: ["feedback"]
        });
      }
    }
  });

export const updateTeamScoreSchema = z.object({
  score: z.number().int().min(0).max(9999)
});

export const updateTeamWinnerSchema = z.object({
  isWinner: z.boolean()
});

export const updateAppSettingsSchema = z.object({
  resultsDeclared: z.boolean()
});

const judgeNameSchema = z.object({
  name: z.string().trim().min(2).max(80)
});

const judgeMemberSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  name: z.string().trim().min(2).max(80)
});

export const createJudgePanelSchema = z.object({
  judges: z.array(judgeNameSchema).min(1).max(5)
});

export const updateJudgePanelSchema = z.object({
  judges: z.array(judgeMemberSchema).min(1).max(5)
});

export const adminJudgePanelIdParamsSchema = z.object({
  id: z.string().min(1)
});

export const assignTeamJudgePanelSchema = z.object({
  judgePanelId: z.string().min(1).max(128).nullable()
});

export const updateTeamJudgeScoresSchema = z.object({
  scores: z
    .array(
      z.object({
        judgeId: z.string().min(1).max(64),
        value: z.number().int().min(0).max(25)
      })
    )
    .min(1)
    .max(5)
});

export const announcementSchema = z.object({
  title: z.string().min(3).max(120),
  body: z.string().min(5).max(2000),
  sendEmail: z.boolean().optional().default(false)
});

export const problemStatementSchema = z.object({
  themeId: z.string().min(1).max(128),
  title: z.string().min(3).max(160),
  description: z.string().min(10).max(8000),
  /** Optional override; otherwise server assigns PS-HW-001 / PS-SW-001 / PS-MISC-001 */
  code: z
    .string()
    .trim()
    .max(32)
    .regex(/^PS-(HW|SW|MISC)-\d{3,}$/i, "Use a code like PS-HW-001")
    .optional()
});

export const themeSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    category: z.enum(["HARDWARE", "SOFTWARE", "MISC"]),
    description: z.string().trim().max(8000).optional().default("")
  })
  .superRefine((data, ctx) => {
    if (data.category === "MISC" && String(data.description || "").trim().length < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Misc — Student Innovation themes need a brief description (at least 10 characters).",
        path: ["description"]
      });
    }
  });

export const publishDraftsSchema = z
  .object({
    scope: z.enum(["all", "themes", "problemStatements"]).default("all")
  })
  .default({ scope: "all" });

export const adminTeamParamsSchema = z.object({
  id: z.string().min(1)
});

export const adminTeamIdParamsSchema = z.object({
  teamId: z.string().min(1)
});

export const adminRemoveMemberParamsSchema = z.object({
  teamId: z.string().min(1),
  memberEmail: z.string().email()
});

export const adminUserEmailParamsSchema = z.object({
  email: z.string().email()
});

export const adminProblemStatementIdParamsSchema = z.object({
  id: z.string().min(1)
});

export const adminThemeIdParamsSchema = z.object({
  themeId: z.string().min(1)
});
