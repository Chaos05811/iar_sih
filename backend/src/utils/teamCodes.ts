import type { Transaction } from "firebase-admin/firestore";
import { ERROR_CODES } from "../config/constants.js";
import { generateTeamCode } from "./generateTeamCode.js";
import { teamCodesCollection } from "./firestoreRefs.js";
import { HttpError } from "./httpError.js";

/** Read-only: find an unused team code (no writes). */
export async function findAvailableTeamCode(tx: Transaction): Promise<string> {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const candidate = generateTeamCode();
    const codeSnap = await tx.get(teamCodesCollection.doc(candidate));
    if (!codeSnap.exists) {
      return candidate;
    }
  }

  throw new HttpError(409, ERROR_CODES.CONFLICT, "Could not reserve a unique team code.");
}

/** Write-only: claim a previously verified-free code. */
export function commitTeamCode(
  tx: Transaction,
  code: string,
  teamId: string,
  createdAt: FirebaseFirestore.FieldValue
) {
  tx.create(teamCodesCollection.doc(code), { teamId, createdAt });
}

/** @deprecated Prefer findAvailableTeamCode + commitTeamCode (reads before writes). */
export async function reserveUniqueTeamCode(
  tx: Transaction,
  teamId: string,
  createdAt: FirebaseFirestore.FieldValue
) {
  const code = await findAvailableTeamCode(tx);
  commitTeamCode(tx, code, teamId, createdAt);
  return code;
}
