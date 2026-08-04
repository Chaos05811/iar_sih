import { createHash } from "node:crypto";
import { TtlCache } from "../utils/ttlCache.js";
import type { UserDoc } from "../types/models.js";

export type CachedToken = {
  uid: string;
  email: string;
  exp: number;
};

const TOKEN_TTL_MS = 8 * 60 * 1000;
const USER_TTL_MS = 20 * 1000;

const tokenCache = new TtlCache<CachedToken>(TOKEN_TTL_MS);
const userCache = new TtlCache<UserDoc>(USER_TTL_MS);

function tokenKey(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function getCachedToken(token: string): CachedToken | undefined {
  const cached = tokenCache.get(tokenKey(token));
  if (!cached) return undefined;
  // Respect Firebase token expiry if present
  if (cached.exp && cached.exp * 1000 < Date.now()) {
    tokenCache.delete(tokenKey(token));
    return undefined;
  }
  return cached;
}

export function setCachedToken(token: string, value: CachedToken): void {
  const ttlFromExp = value.exp ? Math.max(0, value.exp * 1000 - Date.now() - 30_000) : TOKEN_TTL_MS;
  const ttl = Math.min(TOKEN_TTL_MS, ttlFromExp || TOKEN_TTL_MS);
  if (ttl <= 0) return;
  tokenCache.set(tokenKey(token), value, ttl);
}

export function getCachedUser(email: string): UserDoc | undefined {
  return userCache.get(String(email).trim().toLowerCase());
}

export function setCachedUser(user: UserDoc): void {
  if (!user?.email) return;
  userCache.set(String(user.email).trim().toLowerCase(), user, USER_TTL_MS);
}

export function invalidateUser(email: string): void {
  userCache.delete(String(email).trim().toLowerCase());
}

export function invalidateUsers(emails: string[]): void {
  for (const email of emails) invalidateUser(email);
}

/** Drop cached ID-token lookups for this email (after admin delete / revoke). */
export function invalidateTokensForEmail(email: string): void {
  const target = String(email).trim().toLowerCase();
  const dead: string[] = [];
  tokenCache.forEach((value, key) => {
    if (String(value.email).trim().toLowerCase() === target) dead.push(key);
  });
  for (const key of dead) tokenCache.delete(key);
}
