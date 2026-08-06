import { TtlCache } from "../utils/ttlCache.js";

const OPENWORLD_TTL_MS = 30 * 1000;
const ANNOUNCEMENTS_TTL_MS = 5 * 60 * 1000;
const PROBLEM_STATEMENTS_TTL_MS = 5 * 60 * 1000;
const APPROVED_TEAMS_TTL_MS = 30 * 1000;
const TEAMS_LIST_TTL_MS = 20 * 1000;
const ADMIN_LIST_TTL_MS = 20 * 1000;

const openworldCache = new TtlCache<unknown>(OPENWORLD_TTL_MS);
const announcementsCache = new TtlCache<unknown>(ANNOUNCEMENTS_TTL_MS);
const problemStatementsCache = new TtlCache<unknown>(PROBLEM_STATEMENTS_TTL_MS);
const approvedTeamsCache = new TtlCache<unknown>(APPROVED_TEAMS_TTL_MS);
const teamsListCache = new TtlCache<unknown>(TEAMS_LIST_TTL_MS);

/** Single store; entries keyed independently (admin-teams / admin-users / admin-ps). */
const adminListCache = new TtlCache<unknown>(ADMIN_LIST_TTL_MS);

const OPENWORLD_KEY = "all";
const ANNOUNCEMENTS_KEY = "all";
const PROBLEM_STATEMENTS_KEY = "live";
const APPROVED_KEY = "approved";

export type AdminCacheKey = "admin-teams" | "admin-users" | "admin-ps";

/**
 * Monotonic epoch per admin cache key. Invalidate bumps only that key so a slow
 * GET for one list cannot repopulate after a bust of another.
 */
const adminEpochs = new Map<AdminCacheKey, number>([
  ["admin-teams", 0],
  ["admin-users", 0],
  ["admin-ps", 0]
]);

function adminEpoch(key: AdminCacheKey): number {
  return adminEpochs.get(key) ?? 0;
}

function beginAdminCacheFill(key: AdminCacheKey): number {
  return adminEpoch(key);
}

function setCachedAdminIfCurrent<T>(key: AdminCacheKey, epoch: number, value: T): boolean {
  if (epoch !== adminEpoch(key)) return false;
  adminListCache.set(key, value, ADMIN_LIST_TTL_MS);
  return true;
}

function invalidateAdminCacheKeys(...keys: AdminCacheKey[]): void {
  for (const key of keys) {
    adminEpochs.set(key, adminEpoch(key) + 1);
    adminListCache.delete(key);
  }
}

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
  invalidateAdminProblemStatements();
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

/* —— Admin list caches (20s TTL + per-key epoch guards) —— */

export function getCachedAdminTeams<T>(): T | undefined {
  return adminListCache.get("admin-teams") as T | undefined;
}

export function beginAdminTeamsFill(): number {
  return beginAdminCacheFill("admin-teams");
}

export function setCachedAdminTeamsIfCurrent<T>(epoch: number, value: T): boolean {
  return setCachedAdminIfCurrent("admin-teams", epoch, value);
}

export function invalidateAdminTeams(): void {
  invalidateAdminCacheKeys("admin-teams");
}

export function getCachedAdminUsers<T>(): T | undefined {
  return adminListCache.get("admin-users") as T | undefined;
}

export function beginAdminUsersFill(): number {
  return beginAdminCacheFill("admin-users");
}

export function setCachedAdminUsersIfCurrent<T>(epoch: number, value: T): boolean {
  return setCachedAdminIfCurrent("admin-users", epoch, value);
}

export function invalidateAdminUsers(): void {
  invalidateAdminCacheKeys("admin-users");
}

export function getCachedAdminProblemStatements<T>(): T | undefined {
  return adminListCache.get("admin-ps") as T | undefined;
}

export function beginAdminProblemStatementsFill(): number {
  return beginAdminCacheFill("admin-ps");
}

export function setCachedAdminProblemStatementsIfCurrent<T>(epoch: number, value: T): boolean {
  return setCachedAdminIfCurrent("admin-ps", epoch, value);
}

export function invalidateAdminProblemStatements(): void {
  invalidateAdminCacheKeys("admin-ps");
}

/** Team docs / openworld / ranks — does not touch admin-users or admin-ps. */
export function invalidateDirectoryTeamCaches(): void {
  invalidateOpenworld();
  invalidateTeamsLists();
  invalidateAdminTeams();
}

/** Roster / membership / user directory — teams + users; not admin-ps. */
export function invalidateDirectoryCaches(): void {
  invalidateOpenworld();
  invalidateTeamsLists();
  invalidateAdminCacheKeys("admin-teams", "admin-users");
}
