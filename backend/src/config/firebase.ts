import admin from "firebase-admin";
import { env } from "./env.js";

export function getFirebaseAdmin() {
  if (admin.apps.length > 0) return admin;

  if (env.AUTH_BYPASS_ENABLED || process.env.FIRESTORE_EMULATOR_HOST) {
    admin.initializeApp({
      projectId: env.FIREBASE_PROJECT_ID ?? "iar-sih-local"
    });
    return admin;
  }

  if (env.GOOGLE_APPLICATION_CREDENTIALS) {
    admin.initializeApp({
      credential: admin.credential.applicationDefault(),
      projectId: env.FIREBASE_PROJECT_ID
    });
    return admin;
  }

  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) {
    throw new Error("Firebase Admin credentials are required when auth bypass is disabled.");
  }

  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n")
    })
  });

  return admin;
}
