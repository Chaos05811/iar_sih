import { FieldValue } from "firebase-admin/firestore";
import { settingsCollection } from "./firestoreRefs.js";

const APP_SETTINGS_ID = "app";

export type AppSettings = {
  resultsDeclared: boolean;
};

export async function readAppSettings(): Promise<AppSettings> {
  const snap = await settingsCollection.doc(APP_SETTINGS_ID).get();
  const data = snap.exists ? snap.data() : {};
  return {
    resultsDeclared: Boolean(data?.resultsDeclared)
  };
}

export async function writeAppSettings(patch: AppSettings) {
  await settingsCollection.doc(APP_SETTINGS_ID).set(
    {
      resultsDeclared: Boolean(patch.resultsDeclared),
      updatedAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  );
  return readAppSettings();
}

export function redactPublicTeamResults<T extends Record<string, unknown>>(team: T): T {
  return {
    ...team,
    score: 0,
    scoreLabel: "00",
    isWinner: false,
    qualified: false,
    judgePanelId: null,
    judgeScores: [],
    judgePanel: null,
    judgeBreakdown: []
  };
}
