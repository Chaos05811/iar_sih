import { firestore } from "../config/firestore.js";
import { ALLOWED_EMAIL_DOMAIN, EMAIL_WHITELIST } from "../config/constants.js";

export const usersCollection = firestore.collection("users");
export const teamsCollection = firestore.collection("teams");
export const teamCodesCollection = firestore.collection("teamCodes");
export const teamNamesCollection = firestore.collection("teamNames");
export const teamRequestsCollection = firestore.collection("teamRequests");
export const notificationsCollection = firestore.collection("notifications");
export const announcementsCollection = firestore.collection("announcements");
export const problemStatementsCollection = firestore.collection("problemStatements");
export const themesCollection = firestore.collection("themes");
export const judgePanelsCollection = firestore.collection("judgePanels");
export const settingsCollection = firestore.collection("settings");
export const agentLocksCollection = firestore.collection("agentLocks");

export function normalizeEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.includes("/")) {
    throw new Error("Invalid email document id.");
  }
  return normalized;
}

export function isAllowedIarEmail(email: string) {
  const normalized = normalizeEmail(email);
  return (
    normalized.endsWith(ALLOWED_EMAIL_DOMAIN) ||
    (EMAIL_WHITELIST as readonly string[]).includes(normalized)
  );
}

export function normalizeTeamCode(teamCode: string) {
  return teamCode.trim().toUpperCase();
}
