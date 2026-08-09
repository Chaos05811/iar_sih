import type { ThemeCategory } from "../types/models.js";
import { problemStatementsCollection, themesCollection } from "./firestoreRefs.js";
import type { ProblemStatementDoc, ThemeDoc } from "../types/models.js";
import { HttpError } from "./httpError.js";
import { ERROR_CODES } from "../config/constants.js";

export function categoryCodePrefix(category: ThemeCategory): string {
  if (category === "SOFTWARE") return "PS-SW";
  if (category === "MISC") return "PS-MISC";
  return "PS-HW";
}

const CODE_RE = /^PS-(HW|SW|MISC)-(\d{3,})$/i;

export function normalizePsCode(raw: string): string {
  return String(raw || "")
    .trim()
    .toUpperCase();
}

export function isValidPsCode(code: string): boolean {
  return CODE_RE.test(normalizePsCode(code));
}

function seqFromCode(code: string, prefix: string): number | null {
  const normalized = normalizePsCode(code);
  const re = new RegExp(`^${prefix}-(\\d+)$`, "i");
  const match = normalized.match(re);
  return match ? Number.parseInt(match[1], 10) : null;
}

/** Next unique code for a category, e.g. PS-HW-001 */
export async function allocateProblemStatementCode(
  category: ThemeCategory,
  reserved: Set<string> = new Set()
): Promise<string> {
  const prefix = categoryCodePrefix(category);
  const snap = await problemStatementsCollection.select("code").get();
  let max = 0;
  const used = new Set(Array.from(reserved, normalizePsCode));

  for (const doc of snap.docs) {
    const code = doc.data()?.code;
    if (typeof code !== "string" || !code.trim()) continue;
    const normalized = normalizePsCode(code);
    used.add(normalized);
    const seq = seqFromCode(normalized, prefix);
    if (seq != null && seq > max) max = seq;
  }

  for (const code of used) {
    const seq = seqFromCode(code, prefix);
    if (seq != null && seq > max) max = seq;
  }

  let next = max + 1;
  let candidate = `${prefix}-${String(next).padStart(3, "0")}`;
  while (used.has(candidate)) {
    next += 1;
    candidate = `${prefix}-${String(next).padStart(3, "0")}`;
  }
  return candidate;
}

export async function assertPsCodeAvailable(code: string, exceptId?: string) {
  const normalized = normalizePsCode(code);
  if (!isValidPsCode(normalized)) {
    throw new HttpError(
      400,
      ERROR_CODES.BAD_REQUEST,
      "Problem statement ID must look like PS-HW-001, PS-SW-001, or PS-MISC-001."
    );
  }
  const snap = await problemStatementsCollection.where("code", "==", normalized).limit(2).get();
  const clash = snap.docs.find((doc) => doc.id !== exceptId);
  if (clash) {
    throw new HttpError(409, ERROR_CODES.CONFLICT, `Problem statement ID ${normalized} is already in use.`);
  }
  return normalized;
}

/**
 * Assign durable codes to any legacy problem statements missing `code`.
 * Returns the hydrated docs (with codes) for serialization.
 */
export async function ensureProblemStatementCodes(
  docs: Array<{ id: string; data: Omit<ProblemStatementDoc, "id"> }>
): Promise<{ items: ProblemStatementDoc[]; wrote: boolean }> {
  const themeIds = Array.from(
    new Set(docs.map((d) => d.data.themeId).filter((id): id is string => Boolean(id)))
  );
  const themeCategory = new Map<string, ThemeCategory>();
  await Promise.all(
    themeIds.map(async (themeId) => {
      const snap = await themesCollection.doc(themeId).get();
      if (!snap.exists) return;
      const theme = snap.data() as Omit<ThemeDoc, "id">;
      themeCategory.set(themeId, theme.category || "HARDWARE");
    })
  );

  const reserved = new Set<string>();
  for (const entry of docs) {
    if (typeof entry.data.code === "string" && entry.data.code.trim()) {
      reserved.add(normalizePsCode(entry.data.code));
    }
  }

  const items: ProblemStatementDoc[] = [];
  let wrote = false;

  for (const entry of docs) {
    const existing = typeof entry.data.code === "string" ? normalizePsCode(entry.data.code) : "";
    if (existing) {
      items.push({ id: entry.id, ...entry.data, code: existing });
      continue;
    }

    const category = (entry.data.themeId && themeCategory.get(entry.data.themeId)) || "HARDWARE";
    const code = await allocateProblemStatementCode(category, reserved);
    reserved.add(code);
    await problemStatementsCollection.doc(entry.id).update({ code });
    wrote = true;
    items.push({ id: entry.id, ...entry.data, code });
  }

  return { items, wrote };
}
