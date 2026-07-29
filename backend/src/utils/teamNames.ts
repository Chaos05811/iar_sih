import type { Transaction } from "firebase-admin/firestore";
import { ERROR_CODES } from "../config/constants.js";
import { teamNamesCollection } from "./firestoreRefs.js";
import { HttpError } from "./httpError.js";

/** Case-insensitive uniqueness key for team names. */
export function normalizeTeamNameKey(name: string) {
  const key = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\//g, "-");
  if (!key) {
    throw new HttpError(400, ERROR_CODES.BAD_REQUEST, "Team name is required.");
  }
  return key;
}

/** Read-only: ensure name is free (or owned by this team). Returns normalized key. */
export async function assertTeamNameAvailable(tx: Transaction, teamId: string, name: string) {
  const key = normalizeTeamNameKey(name);
  const snap = await tx.get(teamNamesCollection.doc(key));
  if (snap.exists) {
    const data = snap.data() as { teamId?: string } | undefined;
    if (data?.teamId && data.teamId !== teamId) {
      throw new HttpError(409, ERROR_CODES.CONFLICT, "That team name is already taken. Choose another.");
    }
  }
  return key;
}

/** Write-only: claim a previously verified name key. */
export function commitTeamName(
  tx: Transaction,
  teamId: string,
  name: string,
  createdAt: FirebaseFirestore.FieldValue,
  key = normalizeTeamNameKey(name)
) {
  tx.set(
    teamNamesCollection.doc(key),
    { teamId, name: String(name).trim(), createdAt },
    { merge: true }
  );
  return key;
}

/** Write-only: drop a name reservation. */
export function releaseTeamName(tx: Transaction, name: string) {
  try {
    const key = normalizeTeamNameKey(name);
    tx.delete(teamNamesCollection.doc(key));
  } catch {
    /* ignore invalid / empty names on cleanup */
  }
}

/** @deprecated Prefer assertTeamNameAvailable + commitTeamName (reads before writes). */
export async function reserveUniqueTeamName(
  tx: Transaction,
  teamId: string,
  name: string,
  createdAt: FirebaseFirestore.FieldValue
) {
  const key = await assertTeamNameAvailable(tx, teamId, name);
  commitTeamName(tx, teamId, name, createdAt, key);
  return key;
}
