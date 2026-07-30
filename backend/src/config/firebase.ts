import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import admin from "firebase-admin";
import { env } from "./env.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localKeyPath = path.resolve(__dirname, "../../serviceAccountKey.json");

function loadServiceAccountFromFile() {
  const fromEnv = env.GOOGLE_APPLICATION_CREDENTIALS;
  const candidates = [fromEnv, localKeyPath].filter(Boolean) as string[];

  for (const candidate of candidates) {
    const resolved = path.isAbsolute(candidate) ? candidate : path.resolve(process.cwd(), candidate);
    if (!fs.existsSync(resolved)) continue;
    const raw = JSON.parse(fs.readFileSync(resolved, "utf8")) as {
      project_id?: string;
      client_email?: string;
      private_key?: string;
    };
    if (!raw.client_email || !raw.private_key) continue;
    return {
      projectId: raw.project_id || env.FIREBASE_PROJECT_ID || "iar-sih",
      clientEmail: raw.client_email,
      privateKey: raw.private_key,
      source: resolved
    };
  }
  return null;
}

export function hasFirebaseCredentials() {
  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return true;
  }
  return Boolean(loadServiceAccountFromFile());
}

export function getFirebaseAdmin() {
  if (admin.apps.length > 0) return admin;

  // Guard: never talk to emulator when connecting to production.
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    console.warn(
      "[firebase] Clearing FIRESTORE_EMULATOR_HOST so Admin SDK uses cloud Firestore."
    );
    delete process.env.FIRESTORE_EMULATOR_HOST;
  }
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  }

  const projectId = env.FIREBASE_PROJECT_ID ?? "iar-sih";
  const fileCreds = loadServiceAccountFromFile();

  if (env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n")
      }),
      projectId,
      storageBucket: "iar-sih.firebasestorage.app"
    });
    console.log(`[firebase] Admin initialized with env cert for project ${projectId}`);
    return admin;
  }

  if (fileCreds) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: fileCreds.projectId,
        clientEmail: fileCreds.clientEmail,
        privateKey: fileCreds.privateKey
      }),
      projectId: fileCreds.projectId,
      storageBucket: "iar-sih.firebasestorage.app"
    });
    console.log(`[firebase] Admin initialized from ${fileCreds.source} (project ${fileCreds.projectId})`);
    return admin;
  }

  throw new Error(
    "Firebase Admin credentials missing. Download a service account JSON for project iar-sih " +
      "from Firebase Console → Project settings → Service accounts → Generate new private key, " +
      "save it as backend/serviceAccountKey.json (gitignored), then restart the backend."
  );
}
