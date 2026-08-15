import { Router } from "express";
import { authMiddleware, requireUser } from "../../middlewares/auth.middleware.js";
import { readRateLimit } from "../../middlewares/rateLimit.middleware.js";
import {
  getCachedProblemStatements,
  invalidateProblemStatements,
  setCachedProblemStatements
} from "../../cache/listCache.js";
import { sendData } from "../../utils/apiResponse.js";
import { ERROR_CODES } from "../../config/constants.js";
import { HttpError } from "../../utils/httpError.js";
import {
  PPT_TEMPLATE_FILE_NAME,
  createPptTemplateDownloadUrl
} from "../../utils/storage.js";
import {
  problemStatementsCollection,
  teamsCollection,
  themesCollection
} from "../../utils/firestoreRefs.js";
import {
  publicProblemStatement,
  publicTheme,
  isProblemStatementLive,
  isThemeLive
} from "../../utils/serializers.js";
import { ensureProblemStatementCodes } from "../../utils/problemStatementCodes.js";
import { teamFromSnap } from "../../utils/firestoreLoaders.js";
import type { ProblemStatementDoc, ThemeDoc } from "../../types/models.js";

export const problemStatementsRouter = Router();

problemStatementsRouter.get(
  "/presentations/template/download-url",
  authMiddleware,
  requireUser,
  readRateLimit,
  async (req, res, next) => {
    try {
      const user = req.currentUser;
      const isRoleLeader = user?.role === "LEADER";
      const team = user?.teamId ? teamFromSnap(await teamsCollection.doc(user.teamId).get()) : null;
      const isTeamLeader = Boolean(team && team.leaderEmail === user?.email);
      if (!isRoleLeader && !isTeamLeader) {
        throw new HttpError(
          403,
          ERROR_CODES.FORBIDDEN,
          "Only the team leader can download the PPT template."
        );
      }
      const downloadUrl = await createPptTemplateDownloadUrl();
      sendData(res, {
        downloadUrl,
        fileName: PPT_TEMPLATE_FILE_NAME
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes("missing from storage")) {
        next(
          new HttpError(
            404,
            ERROR_CODES.NOT_FOUND,
            "Presentation template is not available right now."
          )
        );
        return;
      }
      next(error);
    }
  }
);

type PublicPs = ReturnType<typeof publicProblemStatement> & { selectedByTeamsCount: number };
type ChallengesCatalog = {
  themes: Array<ReturnType<typeof publicTheme> & { problemStatements: PublicPs[] }>;
};

async function loadSelectionCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const snap = await teamsCollection.select("problemStatementId").get();
  for (const doc of snap.docs) {
    const id = doc.data()?.problemStatementId;
    if (typeof id === "string" && id) {
      counts.set(id, (counts.get(id) || 0) + 1);
    }
  }
  return counts;
}

function withCounts(
  catalog: ChallengesCatalog,
  counts: Map<string, number>
): ChallengesCatalog {
  return {
    themes: catalog.themes.map((theme) => ({
      ...theme,
      problemStatements: theme.problemStatements.map((ps) => ({
        ...ps,
        selectedByTeamsCount: counts.get(ps.id) || 0
      }))
    }))
  };
}

/** Live themes + nested live problem statements for Challenges. */
problemStatementsRouter.get(
  "/problem-statements",
  authMiddleware,
  requireUser,
  readRateLimit,
  async (_req, res, next) => {
    try {
      const countsPromise = loadSelectionCounts();
      const cached = getCachedProblemStatements<ChallengesCatalog>();
      if (cached) {
        const counts = await countsPromise;
        sendData(res, withCounts(cached, counts));
        return;
      }

      const [themeSnap, psSnap, counts] = await Promise.all([
        themesCollection.get(),
        problemStatementsCollection.orderBy("createdAt", "desc").get(),
        countsPromise
      ]);

      const liveThemes = themeSnap.docs
        .map((doc) => {
          const theme: ThemeDoc = { id: doc.id, ...(doc.data() as Omit<ThemeDoc, "id">) };
          if (!isThemeLive(theme)) return null;
          return publicTheme(theme);
        })
        .filter((t): t is NonNullable<typeof t> => Boolean(t));

      liveThemes.sort((a, b) => {
        const ra = a.category === "HARDWARE" ? 0 : a.category === "SOFTWARE" ? 1 : a.category === "MISC" ? 2 : 9;
        const rb = b.category === "HARDWARE" ? 0 : b.category === "SOFTWARE" ? 1 : b.category === "MISC" ? 2 : 9;
        if (ra !== rb) return ra - rb;
        return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name);
      });

      const { items: ensuredPs, wrote } = await ensureProblemStatementCodes(
        psSnap.docs.map((doc) => ({
          id: doc.id,
          data: doc.data() as Omit<ProblemStatementDoc, "id">
        }))
      );
      if (wrote) {
        invalidateProblemStatements();
      }

      const livePs = ensuredPs
        .filter((ps) => isProblemStatementLive(ps) && Boolean(ps.themeId))
        .map((ps) => publicProblemStatement(ps));

      const catalog: ChallengesCatalog = {
        themes: liveThemes.map((theme) => ({
          ...theme,
          problemStatements: livePs
            .filter((ps) => ps.themeId === theme.id)
            .map((ps) => ({
              ...ps,
              selectedByTeamsCount: counts.get(ps.id) || 0
            }))
        }))
      };

      // Cache structure without depending on live counts (counts reapplied on read).
      setCachedProblemStatements({
        themes: catalog.themes.map((theme) => ({
          ...theme,
          problemStatements: theme.problemStatements.map(({ selectedByTeamsCount: _c, ...ps }) => ({
            ...ps,
            selectedByTeamsCount: 0
          }))
        }))
      });
      sendData(res, catalog);
    } catch (error) {
      next(error);
    }
  }
);
