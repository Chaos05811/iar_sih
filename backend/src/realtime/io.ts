import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { corsOrigins } from "../config/env.js";
import { attachRealtimeHandlers } from "./handlers.js";

let io: Server | null = null;

export function getIo() {
  return io;
}

export function initRealtime(httpServer: HttpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: corsOrigins(),
      credentials: true
    },
    path: "/socket.io"
  });

  attachRealtimeHandlers(io);
  console.log("[boot] WebSocket (Socket.IO) ready on /socket.io");
  return io;
}

export function userRoom(email: string) {
  return `user:${String(email).trim().toLowerCase()}`;
}

export function teamRoom(teamId: string) {
  return `team:${teamId}`;
}
