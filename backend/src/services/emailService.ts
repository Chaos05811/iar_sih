import nodemailer from "nodemailer";
import { env } from "../config/env.js";

type MailPayload = {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
};

function createTransport() {
  if (!env.SMTP_USER || !env.SMTP_PASS) {
    return null;
  }
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS
    }
  });
}

export async function sendMail(payload: MailPayload) {
  const transport = createTransport();
  if (!transport) {
    console.warn("[email] SMTP not configured; skipped send:", payload.subject, "→", payload.to);
    return { skipped: true as const };
  }

  await transport.sendMail({
    from: `"SIH Sprint 2026" <${env.SMTP_USER}>`,
    to: payload.to,
    subject: payload.subject,
    text: payload.text,
    html: payload.html ?? `<pre style="font-family:sans-serif">${payload.text}</pre>`
  });

  return { skipped: false as const };
}

export async function emailJoinRequest(toLeader: string, requesterName: string, teamName: string, teamCode: string) {
  return sendMail({
    to: toLeader,
    subject: `[SIH Sprint] Join request for ${teamName}`,
    text: `${requesterName} requested to join your team "${teamName}" (${teamCode}). Open the Squad tab to accept or reject.`
  });
}

export async function emailJoinDecision(
  toRequester: string,
  decision: "accept" | "reject",
  teamName: string
) {
  const accepted = decision === "accept";
  return sendMail({
    to: toRequester,
    subject: accepted
      ? `[SIH Sprint] You were accepted into ${teamName}`
      : `[SIH Sprint] Join request declined — ${teamName}`,
    text: accepted
      ? `Your request to join "${teamName}" was accepted. Open Squad Builder to view the roster.`
      : `Your request to join "${teamName}" was declined by the team leader.`
  });
}

export async function emailAnnouncement(toEmails: string[], title: string, body: string) {
  if (!toEmails.length) return { skipped: true as const, count: 0 };
  const unique = Array.from(new Set(toEmails.map((email) => email.trim().toLowerCase()).filter(Boolean)));
  await sendMail({
    to: unique,
    subject: `[SIH Sprint] ${title}`,
    text: body
  });
  return { skipped: false as const, count: unique.length };
}
