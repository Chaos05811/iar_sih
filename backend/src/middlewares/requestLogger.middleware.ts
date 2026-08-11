import type { NextFunction, Request, Response } from "express";
import { recordHttpRequest } from "../metrics/systemMetrics.js";

function truncatePath(path: string, max = 120): string {
  const s = String(path || "");
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const started = Date.now();
  const { method, originalUrl } = req;

  res.on("finish", () => {
    const ms = Date.now() - started;
    const path = originalUrl || req.url || "";
    const { isHealth } = recordHttpRequest({
      method,
      path,
      status: res.statusCode,
      ms
    });

    // Keepalive probes: do not spam console (still counted as healthHits only).
    if (isHealth) return;

    const email =
      req.currentUser?.email ||
      req.auth?.email ||
      "-";
    const ip = req.ip || req.socket?.remoteAddress || "-";
    const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
    const line = `[http] ${method} ${truncatePath(path)} → ${res.statusCode} ${ms}ms email=${email} ip=${ip}`;
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
  });

  next();
}
