import type { Socket } from "socket.io";
import { ERROR_CODES, IAR_EMAIL_ERROR } from "../config/constants.js";
import { env } from "../config/env.js";
import { getFirebaseAdmin } from "../config/firebase.js";
import { getCachedToken, getCachedUser, setCachedToken, setCachedUser } from "../cache/authCache.js";
import { isAllowedIarEmail, normalizeEmail, usersCollection } from "../utils/firestoreRefs.js";
import { userFromSnap } from "../utils/firestoreLoaders.js";
import type { UserDoc } from "../types/models.js";

export type SocketAuthData = {
  email: string;
  firebaseUid: string;
  user: UserDoc | null;
};

function hintUser(
  email: string,
  firebaseUid: string,
  teamIdHint: string | null,
  roleHint: string | null,
  nameHint: string | null
): UserDoc | null {
  if (!teamIdHint && !nameHint) return null;
  return {
    id: email,
    email,
    firebaseUid,
    name: nameHint || email,
    sem: 0,
    branch: "",
    gender: "",
    phone_no: "",
    agentCardId: null,
    role: (roleHint as UserDoc["role"]) || (teamIdHint ? "MEMBER" : "INDIVIDUAL"),
    teamId: teamIdHint
  };
}

export async function authenticateSocket(socket: Socket): Promise<SocketAuthData> {
  const token = typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : "";
  const bypassEmail =
    typeof socket.handshake.auth?.devEmail === "string" ? socket.handshake.auth.devEmail : "";
  const teamIdHint =
    typeof socket.handshake.auth?.teamIdHint === "string" && socket.handshake.auth.teamIdHint
      ? String(socket.handshake.auth.teamIdHint)
      : null;
  const roleHint =
    typeof socket.handshake.auth?.roleHint === "string" ? socket.handshake.auth.roleHint : null;
  const nameHint =
    typeof socket.handshake.auth?.nameHint === "string" ? socket.handshake.auth.nameHint : null;

  let email = "";
  let firebaseUid = "";

  if (token) {
    const cached = getCachedToken(token);
    if (cached) {
      email = cached.email;
      firebaseUid = cached.uid;
    } else {
      const decoded = await getFirebaseAdmin().auth().verifyIdToken(token, true);
      if (!decoded.email) {
        throw new Error("Firebase token is missing an email.");
      }
      email = normalizeEmail(decoded.email);
      firebaseUid = decoded.uid;
      if (!isAllowedIarEmail(email)) {
        throw new Error(IAR_EMAIL_ERROR);
      }
      setCachedToken(token, {
        uid: decoded.uid,
        email,
        exp: typeof decoded.exp === "number" ? decoded.exp : Math.floor(Date.now() / 1000) + 3600
      });
    }
  } else if (env.AUTH_BYPASS_ENABLED && bypassEmail) {
    email = normalizeEmail(bypassEmail);
    firebaseUid = env.DEV_USER_FIREBASE_UID;
  } else {
    throw new Error("Missing auth token for WebSocket.");
  }

  if (!isAllowedIarEmail(email)) {
    throw new Error(IAR_EMAIL_ERROR);
  }

  if (teamIdHint) {
    const user = hintUser(email, firebaseUid, teamIdHint, roleHint, nameHint);
    void usersCollection
      .doc(email)
      .get()
      .then((snap) => {
        const live = userFromSnap(snap);
        if (live) {
          setCachedUser(live);
          socket.data.user = live;
          // Re-push with real profile so clients don't keep stub sem:0
          void import("./broadcast.js")
            .then(({ pushSquadToUser }) => pushSquadToUser(email))
            .catch(() => undefined);
        }
      })
      .catch(() => undefined);
    return { email, firebaseUid, user };
  }

  const cachedUser = getCachedUser(email);
  if (cachedUser) {
    return { email, firebaseUid, user: cachedUser };
  }

  const user = userFromSnap(await usersCollection.doc(email).get());
  if (user) setCachedUser(user);
  return { email, firebaseUid, user };
}

export function socketAuthError(error: unknown) {
  const message = error instanceof Error ? error.message : "Unauthorized";
  return new Error(`${ERROR_CODES.UNAUTHORIZED}: ${message}`);
}
