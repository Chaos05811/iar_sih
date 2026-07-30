import { FieldValue } from "firebase-admin/firestore";
import { problemStatementsCollection, teamsCollection } from "./firestoreRefs.js";
import { isProblemStatementLive } from "./serializers.js";
import { deletePresentationFile } from "./storage.js";
import { teamFromSnap } from "./firestoreLoaders.js";
import type { ProblemStatementDoc, TeamDoc } from "../types/models.js";

/** Same order as GET /problem-statements (live only, createdAt desc). */
export async function listLiveProblemStatementIds() {
  const snapshot = await problemStatementsCollection.orderBy("createdAt", "desc").get();
  return snapshot.docs
    .map((doc) => {
      const ps: ProblemStatementDoc = {
        id: doc.id,
        ...(doc.data() as Omit<ProblemStatementDoc, "id">)
      };
      return isProblemStatementLive(ps) ? ps.id : null;
    })
    .filter((id): id is string => Boolean(id));
}

export async function computeProblemStatementNumber(problemStatementId: string) {
  const ids = await listLiveProblemStatementIds();
  const idx = ids.indexOf(problemStatementId);
  return idx >= 0 ? idx + 1 : null;
}

export async function isTeamProblemStatementCurrent(team: TeamDoc) {
  if (!team.problemStatementId) return true;
  const snap = await problemStatementsCollection.doc(team.problemStatementId).get();
  if (!snap.exists) return false;
  const ps: ProblemStatementDoc = {
    id: snap.id,
    ...(snap.data() as Omit<ProblemStatementDoc, "id">)
  };
  return isProblemStatementLive(ps);
}

/** Clear selection when the linked problem statement was deleted or is no longer live. */
export async function sanitizeStaleTeamChallengeSubmission(team: TeamDoc) {
  if (!team.problemStatementId) return team;
  const current = await isTeamProblemStatementCurrent(team);
  if (current) return team;
  return clearTeamChallengeSubmission(team);
}

export async function clearTeamChallengeSubmission(team: TeamDoc) {
  if (team.presentation?.storagePath) {
    await deletePresentationFile(team.presentation.storagePath);
  }

  const now = FieldValue.serverTimestamp();
  await teamsCollection.doc(team.id).update({
    problemStatementId: null,
    problemStatementNumber: null,
    problemStatementSelectedAt: null,
    presentation: null,
    updatedAt: now
  });

  const cleared = {
    ...team,
    problemStatementId: null,
    problemStatementNumber: null,
    problemStatementSelectedAt: null,
    presentation: null
  };
  void import("../realtime/snapshots.js").then(({ seedTeamCache }) => seedTeamCache(cleared));
  void import("../realtime/broadcast.js").then(({ pushSquadToTeam }) =>
    pushSquadToTeam(team.id, cleared.memberEmails, cleared)
  );
  return cleared;
}

export async function clearTeamsWithProblemStatement(problemStatementId: string) {
  const snapshot = await teamsCollection
    .where("problemStatementId", "==", problemStatementId)
    .get();

  const cleared: TeamDoc[] = [];
  for (const doc of snapshot.docs) {
    const team = teamFromSnap(doc);
    if (!team) continue;
    cleared.push(await clearTeamChallengeSubmission(team));
  }
  return cleared;
}
