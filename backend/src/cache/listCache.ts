import { TtlCache } from "../utils/ttlCache.js";

const OPENWORLD_TTL_MS = 30 * 1000;
const ANNOUNCEMENTS_TTL_MS = 5 * 60 * 1000;
const PROBLEM_STATEMENTS_TTL_MS = 5 * 60 * 1000;
const APPROVED_TEAMS_TTL_MS = 30 * 1000;
const TEAMS_LIST_TTL_MS = 20 * 1000;

const openworldCache = new TtlCache<unknown>(OPENWORLD_TTL_MS);
const announcementsCache = new TtlCache<unknown>(ANNOUNCEMENTS_TTL_MS);
const problemStatementsCache = new TtlCache<unknown>(PROBLEM_STATEMENTS_TTL_MS);
const approvedTeamsCache = new TtlCache<unknown>(APPROVED_TEAMS_TTL_MS);
const teamsListCache = new TtlCache<unknown>(TEAMS_LIST_TTL_MS);

const OPENWORLD_KEY = "all";
const ANNOUNCEMENTS_KEY = "all";
const PROBLEM_STATEMENTS_KEY = "live";
const APPROVED_KEY = "approved";

export function getCachedOpenworld<T>(): T | undefined {
  return openworldCache.get(OPENWORLD_KEY) as T | undefined;
}

export function setCachedOpenworld<T>(value: T): void {
  openworldCache.set(OPENWORLD_KEY, value, OPENWORLD_TTL_MS);
}

export function invalidateOpenworld(): void {
  openworldCache.clear();
}

export function getCachedAnnouncements<T>(): T | undefined {
  return announcementsCache.get(ANNOUNCEMENTS_KEY) as T | undefined;
}

export function setCachedAnnouncements<T>(value: T): void {
  announcementsCache.set(ANNOUNCEMENTS_KEY, value, ANNOUNCEMENTS_TTL_MS);
}

export function invalidateAnnouncements(): void {
  announcementsCache.clear();
}

/** Live problem statements for GET /problem-statements (Challenges). */
export function getCachedProblemStatements<T>(): T | undefined {
  return problemStatementsCache.get(PROBLEM_STATEMENTS_KEY) as T | undefined;
}

export function setCachedProblemStatements<T>(value: T): void {
  problemStatementsCache.set(PROBLEM_STATEMENTS_KEY, value, PROBLEM_STATEMENTS_TTL_MS);
}

export function invalidateProblemStatements(): void {
  problemStatementsCache.clear();
}

export function getCachedApprovedTeams<T>(): T | undefined {
  return approvedTeamsCache.get(APPROVED_KEY) as T | undefined;
}

export function setCachedApprovedTeams<T>(value: T): void {
  approvedTeamsCache.set(APPROVED_KEY, value, APPROVED_TEAMS_TTL_MS);
}

export function invalidateApprovedTeams(): void {
  approvedTeamsCache.clear();
}

export function getCachedTeamsList<T>(key: string): T | undefined {
  return teamsListCache.get(key) as T | undefined;
}

export function setCachedTeamsList<T>(key: string, value: T): void {
  teamsListCache.set(key, value, TEAMS_LIST_TTL_MS);
}

export function invalidateTeamsLists(): void {
  teamsListCache.clear();
  approvedTeamsCache.clear();
}

/** Pool / ranks / vacant lists that change when membership or status flips. */
export function invalidateDirectoryCaches(): void {
  invalidateOpenworld();
  invalidateTeamsLists();
}
