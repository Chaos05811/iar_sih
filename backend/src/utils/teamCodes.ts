import type { Transaction } from "firebase-admin/firestore";
import { ERROR_CODES } from "../config/constants.js";
import { generateTeamCode } from "./generateTeamCode.js";
import { teamCodesCollection } from "./firestoreRefs.js";
import { HttpError } from "./httpError.js";

export async function reserveUniqueTeamCode(tx: Transaction, teamId: string, createdAt: FirebaseFirestore.FieldValue) {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const candidate = generateTeamCode();
    const codeRef = teamCodesCollection.doc(candidate);
    const codeSnap = await tx.get(codeRef);

    if (!codeSnap.exists) {
      tx.create(codeRef, { teamId, createdAt });
      return candidate;
    }
  }

  throw new HttpError(409, ERROR_CODES.CONFLICT, "Could not reserve a unique team code.");
}
