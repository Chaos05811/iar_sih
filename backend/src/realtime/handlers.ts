import type { Server, Socket } from "socket.io";
import { authenticateSocket, socketAuthError } from "./socketAuth.js";
import { teamRoom, userRoom } from "./io.js";
import {
  buildBasicSquadSnapshot,
  buildNotificationsSnapshot,
  buildSquadSnapshot
} from "./snapshots.js";
import type { UserDoc } from "../types/models.js";
import { recordWsConnect, recordWsDisconnect } from "../metrics/systemMetrics.js";

const REFRESH_DEBOUNCE_MS = 2000;

/**
 * Fast path: emit basic squad immediately, then full, then notifications.
 */
async function sendInitial(socket: Socket, email: string, knownUser?: UserDoc | null) {
  const started = Date.now();
  try {
    const basic = await buildBasicSquadSnapshot(email, knownUser);
    socket.emit("squad:update", basic);
    console.log(`[ws] squad:basic ${email} ${Date.now() - started}ms partial=${Boolean(basic.partial)}`);
  } catch (error) {
    console.warn("[ws] basic squad failed", email, error instanceof Error ? error.message : error);
  }

  try {
    const full = await buildSquadSnapshot(email, knownUser);
    socket.emit("squad:update", full);
    console.log(`[ws] squad:full ${email} ${Date.now() - started}ms`);
  } catch (error) {
    console.warn("[ws] full squad failed", email, error instanceof Error ? error.message : error);
  }

  try {
    const notifications = await buildNotificationsSnapshot(email);
    socket.emit("notifications:update", notifications);
  } catch (error) {
    console.warn("[ws] notifications failed", email, error instanceof Error ? error.message : error);
  }
}

function allowRefresh(socket: Socket, kind: "squad" | "notifications") {
  const key = kind === "squad" ? "_lastSquadRefresh" : "_lastNotifRefresh";
  const now = Date.now();
  const last = Number(socket.data[key] || 0);
  if (now - last < REFRESH_DEBOUNCE_MS) return false;
  socket.data[key] = now;
  return true;
}

export function attachRealtimeHandlers(io: Server) {
  io.use(async (socket, next) => {
    try {
      const auth = await authenticateSocket(socket);
      socket.data.email = auth.email;
      socket.data.firebaseUid = auth.firebaseUid;
      socket.data.user = auth.user;
      next();
    } catch (error) {
      next(socketAuthError(error));
    }
  });

  io.on("connection", (socket) => {
    const email = String(socket.data.email || "");
    if (!email) {
      socket.disconnect(true);
      return;
    }

    socket.join(userRoom(email));
    socket.join("openworld");
    const teamId = socket.data.user?.teamId;
    if (teamId) {
      socket.join(teamRoom(teamId));
    }

    const connected = recordWsConnect({
      id: socket.id,
      email,
      teamId: teamId || null
    });
    console.log(
      `[ws] connected ${email} sid=${socket.id} teamId=${teamId || "-"} wsClients=${connected.clients} onlineUsers=${connected.onlineUsers}`
    );

    void sendInitial(socket, email, socket.data.user ?? null);

    socket.on("squad:refresh", () => {
      if (!allowRefresh(socket, "squad")) return;
      void sendInitial(socket, email, socket.data.user ?? null);
    });

    socket.on("notifications:refresh", async () => {
      if (!allowRefresh(socket, "notifications")) return;
      try {
        const notifications = await buildNotificationsSnapshot(email);
        socket.emit("notifications:update", notifications);
      } catch (error) {
        console.warn("[ws] notifications:refresh failed", error);
      }
    });

    socket.on("disconnect", (reason) => {
      const left = recordWsDisconnect(socket.id);
      console.log(
        `[ws] disconnected ${email} reason=${reason} wsClients=${left.clients} onlineUsers=${left.onlineUsers}`
      );
    });
  });
}
