import { getIo, teamRoom, userRoom } from "./io.js";
import {
  buildBasicSquadSnapshot,
  buildNotificationsSnapshot,
  buildSquadSnapshot,
  invalidateSquadCache,
  seedTeamCache
} from "./snapshots.js";
import { teamsCollection } from "../utils/firestoreRefs.js";
import { teamFromSnap } from "../utils/firestoreLoaders.js";
import type { TeamDoc } from "../types/models.js";

export async function pushSquadToUser(email: string) {
  const io = getIo();
  if (!io || !email) return;
  const normalized = String(email).trim().toLowerCase();
  try {
    invalidateSquadCache([normalized]);
    const basic = await buildBasicSquadSnapshot(normalized);
    io.to(userRoom(normalized)).emit("squad:update", basic);
    const full = await buildSquadSnapshot(normalized);
    io.to(userRoom(normalized)).emit("squad:update", full);
  } catch (error) {
    console.warn("[ws] pushSquadToUser failed", email, error instanceof Error ? error.message : error);
  }
}

export async function pushNotificationsToUser(email: string) {
  const io = getIo();
  if (!io || !email) return;
  try {
    const items = await buildNotificationsSnapshot(email);
    io.to(userRoom(email)).emit("notifications:update", items);
  } catch (error) {
    console.warn(
      "[ws] pushNotificationsToUser failed",
      email,
      error instanceof Error ? error.message : error
    );
  }
}

export async function pushSquadToTeam(
  teamId: string,
  extraEmails: string[] = [],
  knownTeam?: TeamDoc | null
) {
  if (!teamId) return;
  const io = getIo();
  const team = knownTeam ?? teamFromSnap(await teamsCollection.doc(teamId).get());
  if (team) seedTeamCache(team);

  const emails = [
    ...new Set<string>([
      ...(team?.memberEmails ?? []),
      ...(team?.leaderEmail ? [team.leaderEmail] : []),
      ...extraEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean)
    ])
  ];

  invalidateSquadCache(emails, [teamId]);

  if (io && team?.leaderEmail) {
    const basic = await buildBasicSquadSnapshot(team.leaderEmail);
    io.to(teamRoom(teamId)).emit("squad:update", basic);
  }

  await Promise.all(emails.map((email) => pushSquadToUser(email)));
}

export async function pushLiveBundle(emails: string[]) {
  const unique = [...new Set(emails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
  invalidateSquadCache(unique);
  await Promise.all(
    unique.map(async (email) => {
      await pushSquadToUser(email);
      await pushNotificationsToUser(email);
    })
  );
}

export function emitOpenworldUpdate() {
  const io = getIo();
  if (!io) return;
  io.to("openworld").emit("openworld:update", { at: Date.now() });
}
