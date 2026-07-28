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

export async function reserveUniqueTeamName(
  tx: Transaction,
  teamId: string,
  name: string,
  createdAt: FirebaseFirestore.FieldValue
) {
  const key = normalizeTeamNameKey(name);
  const nameRef = teamNamesCollection.doc(key);
  const snap = await tx.get(nameRef);
  if (snap.exists) {
    const data = snap.data() as { teamId?: string } | undefined;
    if (data?.teamId && data.teamId !== teamId) {
      throw new HttpError(409, ERROR_CODES.CONFLICT, "That team name is already taken. Choose another.");
    }
  }
  tx.set(nameRef, { teamId, name: String(name).trim(), createdAt }, { merge: true });
  return key;
}

export function releaseTeamName(tx: Transaction, name: string) {
  try {
    const key = normalizeTeamNameKey(name);
    tx.delete(teamNamesCollection.doc(key));
  } catch {
    /* ignore invalid / empty names on cleanup */
  }
}
