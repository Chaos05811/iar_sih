import type { Socket } from "socket.io";
import { ERROR_CODES, IAR_EMAIL_ERROR } from "../config/constants.js";
import { env } from "../config/env.js";
import { getFirebaseAdmin } from "../config/firebase.js";
import { isAllowedIarEmail, normalizeEmail, usersCollection } from "../utils/firestoreRefs.js";
import { userFromSnap } from "../utils/firestoreLoaders.js";
import type { UserDoc } from "../types/models.js";

export type SocketAuthData = {
  email: string;
  firebaseUid: string;
  user: UserDoc | null;
};

export async function authenticateSocket(socket: Socket): Promise<SocketAuthData> {
  const token = typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : "";
  const bypassEmail =
    typeof socket.handshake.auth?.devEmail === "string" ? socket.handshake.auth.devEmail : "";

  let email = "";
  let firebaseUid = "";

  if (token) {
    const decoded = await getFirebaseAdmin().auth().verifyIdToken(token);
    if (!decoded.email) {
      throw new Error("Firebase token is missing an email.");
    }
    email = normalizeEmail(decoded.email);
    firebaseUid = decoded.uid;
  } else if (env.AUTH_BYPASS_ENABLED && bypassEmail) {
    email = normalizeEmail(bypassEmail);
    firebaseUid = env.DEV_USER_FIREBASE_UID;
  } else {
    throw new Error("Missing auth token for WebSocket.");
  }

  if (!isAllowedIarEmail(email)) {
    throw new Error(IAR_EMAIL_ERROR);
  }

  const user = userFromSnap(await usersCollection.doc(email).get());
  return { email, firebaseUid, user };
}

export function socketAuthError(error: unknown) {
  const message = error instanceof Error ? error.message : "Unauthorized";
  return new Error(`${ERROR_CODES.UNAUTHORIZED}: ${message}`);
}
