import { getFirebaseAdmin } from "../config/firebase.js";
import { invalidateTokensForEmail, invalidateUser } from "../cache/authCache.js";
import { normalizeEmail } from "./firestoreRefs.js";

/**
 * Revoke refresh tokens and delete the Firebase Auth user so they cannot
 * stay signed in or reappear in the Auth users list.
 * No-ops if the Auth account is already gone.
 */
export async function revokeAndDeleteAuthUser(email: string): Promise<void> {
  const normalized = normalizeEmail(email);
  invalidateUser(normalized);
  invalidateTokensForEmail(normalized);

  const auth = getFirebaseAdmin().auth();
  try {
    const record = await auth.getUserByEmail(normalized);
    try {
      await auth.revokeRefreshTokens(record.uid);
    } catch (err) {
      console.warn(`[auth] revokeRefreshTokens failed for ${normalized}:`, err);
    }
    await auth.deleteUser(record.uid);
    console.log(`[auth] Deleted Firebase Auth user ${normalized} (${record.uid})`);
  } catch (err: unknown) {
    const code =
      err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
    if (code === "auth/user-not-found") {
      return;
    }
    console.warn(`[auth] Failed to delete Firebase Auth user ${normalized}:`, err);
  }
}
