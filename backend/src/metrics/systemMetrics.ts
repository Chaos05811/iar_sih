import os from "os";
import { getNetworkSnapshot } from "./networkTraffic.js";

const RPM_WINDOW_MS = 60_000;
const ONLINE_EMAILS_CAP = 200;

type WsClient = {
  email: string;
  connectedAt: number;
  teamId: string | null;
};

const startedAt = new Date();
const httpWindow: number[] = [];
let lifetimeTotal = 0;
let lifetimeMsSum = 0;
let healthHits = 0;
const byStatus = { "2xx": 0, "4xx": 0, "5xx": 0, other: 0 };

const wsClients = new Map<string, WsClient>();

let lastCpuUsage = process.cpuUsage();
let lastCpuAt = Date.now();

function isHealthPath(path: string): boolean {
  const bare = String(path || "").split("?")[0];
  return bare === "/health" || bare.endsWith("/health");
}

function statusBucket(status: number): keyof typeof byStatus {
  if (status >= 200 && status < 300) return "2xx";
  if (status >= 400 && status < 500) return "4xx";
  if (status >= 500) return "5xx";
  return "other";
}

function pruneHttpWindow(now = Date.now()): void {
  const cutoff = now - RPM_WINDOW_MS;
  while (httpWindow.length && httpWindow[0]! < cutoff) {
    httpWindow.shift();
  }
}

function mb(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

function cpuPercentApprox(): number {
  const now = Date.now();
  const usage = process.cpuUsage(lastCpuUsage);
  const elapsedMs = Math.max(1, now - lastCpuAt);
  lastCpuUsage = process.cpuUsage();
  lastCpuAt = now;
  // user+system micros → percent of one core over elapsed wall time
  const usedMicros = usage.user + usage.system;
  const pct = (usedMicros / 1000 / elapsedMs) * 100;
  return Math.round(Math.min(100 * os.cpus().length, Math.max(0, pct)) * 10) / 10;
}

export function recordHttpRequest(input: {
  method: string;
  path: string;
  status: number;
  ms: number;
}): { counted: boolean; isHealth: boolean } {
  const path = String(input.path || "");
  if (isHealthPath(path)) {
    healthHits += 1;
    return { counted: false, isHealth: true };
  }

  const now = Date.now();
  pruneHttpWindow(now);
  httpWindow.push(now);

  lifetimeTotal += 1;
  lifetimeMsSum += Math.max(0, Number(input.ms) || 0);
  byStatus[statusBucket(input.status)] += 1;

  return { counted: true, isHealth: false };
}

export function recordWsConnect(input: {
  id: string;
  email: string;
  teamId?: string | null;
}): { clients: number; onlineUsers: number } {
  const email = String(input.email || "")
    .trim()
    .toLowerCase();
  if (!input.id || !email) {
    return getWsCounts();
  }
  wsClients.set(input.id, {
    email,
    connectedAt: Date.now(),
    teamId: input.teamId ? String(input.teamId) : null
  });
  return getWsCounts();
}

export function recordWsDisconnect(socketId: string): { clients: number; onlineUsers: number } {
  wsClients.delete(String(socketId || ""));
  return getWsCounts();
}

export function getWsCounts(): { clients: number; onlineUsers: number } {
  const clients = wsClients.size;
  const onlineUsers = new Set([...wsClients.values()].map((c) => c.email)).size;
  return { clients, onlineUsers };
}

export async function getSystemStatusSnapshot() {
  const now = Date.now();
  pruneHttpWindow(now);
  const mem = process.memoryUsage();
  const { clients, onlineUsers } = getWsCounts();
  const onlineEmails = [...new Set([...wsClients.values()].map((c) => c.email))]
    .sort((a, b) => a.localeCompare(b))
    .slice(0, ONLINE_EMAILS_CAP);
  const network = await getNetworkSnapshot();

  return {
    ok: true as const,
    startedAt: startedAt.toISOString(),
    uptimeSec: Math.floor(process.uptime()),
    http: {
      requestsPerMin: httpWindow.length,
      total: lifetimeTotal,
      byStatus: { ...byStatus },
      avgMs: lifetimeTotal > 0 ? Math.round(lifetimeMsSum / lifetimeTotal) : 0,
      healthHits
    },
    websocket: {
      clients,
      onlineUsers,
      onlineEmails
    },
    process: {
      pid: process.pid,
      node: process.version,
      rssMb: mb(mem.rss),
      heapUsedMb: mb(mem.heapUsed),
      heapTotalMb: mb(mem.heapTotal),
      cpuPercentApprox: cpuPercentApprox()
    },
    host: {
      hostname: os.hostname(),
      loadAvg1: Math.round((os.loadavg()[0] || 0) * 100) / 100,
      freememMb: mb(os.freemem()),
      totalmemMb: mb(os.totalmem())
    },
    network
  };
}
