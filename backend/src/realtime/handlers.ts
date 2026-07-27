import type { Server, Socket } from "socket.io";
import { authenticateSocket, socketAuthError } from "./socketAuth.js";
import { teamRoom, userRoom } from "./io.js";
import { buildNotificationsSnapshot, buildSquadSnapshot } from "./snapshots.js";

async function sendInitial(socket: Socket, email: string) {
  const [squad, notifications] = await Promise.all([
    buildSquadSnapshot(email),
    buildNotificationsSnapshot(email)
  ]);
  socket.emit("squad:update", squad);
  socket.emit("notifications:update", notifications);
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
    const teamId = socket.data.user?.teamId;
    if (teamId) {
      socket.join(teamRoom(teamId));
    }

    console.log(`[ws] connected ${email} sid=${socket.id}`);

    void sendInitial(socket, email);

    socket.on("squad:refresh", () => {
      void sendInitial(socket, email);
    });

    socket.on("disconnect", (reason) => {
      console.log(`[ws] disconnected ${email} reason=${reason}`);
    });
  });
}
