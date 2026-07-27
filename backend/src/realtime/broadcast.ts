import { getIo, teamRoom, userRoom } from "./io.js";
import { buildNotificationsSnapshot, buildSquadSnapshot } from "./snapshots.js";
import { teamsCollection } from "../utils/firestoreRefs.js";
import { teamFromSnap } from "../utils/firestoreLoaders.js";

export async function pushSquadToUser(email: string) {
  const io = getIo();
  if (!io || !email) return;
  try {
    const snapshot = await buildSquadSnapshot(email);
    io.to(userRoom(email)).emit("squad:update", snapshot);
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

/** Push squad snapshot to every current member of a team (+ optional extra emails). */
export async function pushSquadToTeam(teamId: string, extraEmails: string[] = []) {
  if (!teamId) return;
  const team = teamFromSnap(await teamsCollection.doc(teamId).get());
  const emails = new Set<string>([
    ...(team?.memberEmails ?? []),
    ...(team?.leaderEmail ? [team.leaderEmail] : []),
    ...extraEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean)
  ]);

  await Promise.all([...emails].map((email) => pushSquadToUser(email)));

  const io = getIo();
  if (io && team) {
    // Keep team room in sync for any sockets that joined it
    const leaderSnap = await buildSquadSnapshot(team.leaderEmail);
    io.to(teamRoom(teamId)).emit("squad:update", leaderSnap);
  }
}

export async function pushLiveBundle(emails: string[]) {
  const unique = [...new Set(emails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
  await Promise.all(
    unique.map(async (email) => {
      await pushSquadToUser(email);
      await pushNotificationsToUser(email);
    })
  );
}
