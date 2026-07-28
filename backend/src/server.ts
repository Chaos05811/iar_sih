import http from "node:http";
import { app } from "./app.js";
import { env } from "./config/env.js";
import { getFirebaseAdmin, hasFirebaseCredentials } from "./config/firebase.js";
import { initRealtime } from "./realtime/io.js";

// Initialize Admin early so boot fails loudly if credentials are missing.
try {
  getFirebaseAdmin();
} catch (error) {
  console.error("[boot] Firebase Admin init failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
  throw error;
}

const server = http.createServer(app);
initRealtime(server);

server.listen(env.PORT, () => {
  console.log(`[boot] Backend API listening on http://localhost:${env.PORT}`);
  console.log(`[boot] AUTH_BYPASS_ENABLED=${env.AUTH_BYPASS_ENABLED}`);
  console.log(`[boot] FIREBASE_PROJECT_ID=${env.FIREBASE_PROJECT_ID ?? "(unset)"}`);
  console.log(`[boot] firebaseCredentials=${hasFirebaseCredentials()}`);
  console.log(`[boot] FIRESTORE_EMULATOR_HOST=${process.env.FIRESTORE_EMULATOR_HOST || "(unset — cloud Firestore)"}`);
  console.log(`[boot] SMTP configured=${Boolean(env.SMTP_USER && env.SMTP_PASS)}`);
  console.log(`[boot] CORS origins=${env.FRONTEND_ORIGIN}`);
});
