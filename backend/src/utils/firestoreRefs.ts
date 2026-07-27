import { firestore } from "../config/firestore.js";
import { ALLOWED_EMAIL_DOMAIN } from "../config/constants.js";

export const usersCollection = firestore.collection("users");
export const teamsCollection = firestore.collection("teams");
export const teamCodesCollection = firestore.collection("teamCodes");
export const teamRequestsCollection = firestore.collection("teamRequests");
export const notificationsCollection = firestore.collection("notifications");
export const announcementsCollection = firestore.collection("announcements");
export const programSettingsCollection = firestore.collection("programSettings");

export function normalizeEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.includes("/")) {
    throw new Error("Invalid email document id.");
  }
  return normalized;
}

export function isAllowedIarEmail(email: string) {
  return normalizeEmail(email).endsWith(ALLOWED_EMAIL_DOMAIN);
}

export function normalizeTeamCode(teamCode: string) {
  return teamCode.trim().toUpperCase();
}
