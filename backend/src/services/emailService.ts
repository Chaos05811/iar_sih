import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { env } from "../config/env.js";

type MailPayload = {
  to?: string | string[];
  bcc?: string | string[];
  subject: string;
  text: string;
  html?: string;
};

let smtpDisabled = false;
let transporter: Transporter | null = null;

function getTransport(): Transporter | null {
  if (smtpDisabled || !env.SMTP_USER || !env.SMTP_PASS) {
    return null;
  }
  if (transporter) return transporter;

  transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS
    },
    pool: true,
    maxConnections: 3,
    maxMessages: 100,
    rateDelta: 1000,
    rateLimit: 5
  });

  transporter.verify().then(
    () => console.log("[email] SMTP transport verified and ready"),
    (error) =>
      console.warn("[email] SMTP verify failed:", error instanceof Error ? error.message : String(error))
  );

  return transporter;
}

function isPermanentAuthError(message: string) {
  return message.includes("Invalid login") || message.includes("BadCredentials") || message.includes("EAUTH");
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Never throws — bad SMTP must not crash the API process.
 */
export async function sendMail(payload: MailPayload, attempt = 1): Promise<{ skipped: boolean; error?: string }> {
  const transport = getTransport();
  if (!transport) {
    console.warn("[email] SMTP not configured/disabled; skipped:", payload.subject);
    return { skipped: true };
  }

  try {
    await transport.sendMail({
      from: `"${env.MAIL_FROM_NAME ?? "SIH Sprint 2026"}" <${env.SMTP_USER}>`,
      to: payload.to,
      bcc: payload.bcc,
      subject: payload.subject,
      text: payload.text,
      html: payload.html ?? `<pre style="font-family:sans-serif">${payload.text}</pre>`
    });
    return { skipped: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    if (isPermanentAuthError(message)) {
      smtpDisabled = true;
      console.warn("[email] SMTP auth failed — disabling further sends this process:", message);
      return { skipped: true, error: message };
    }

    if (attempt < 3) {
      const backoffMs = attempt * 750;
      console.warn(`[email] send failed (attempt ${attempt}), retrying in ${backoffMs}ms:`, message);
      await delay(backoffMs);
      return sendMail(payload, attempt + 1);
    }

    console.warn("[email] send failed after retries (non-fatal):", message);
    return { skipped: true, error: message };
  }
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

export async function emailTeamStatusChange(
  toLeader: string,
  status: "APPROVED" | "REJECTED",
  teamName: string,
  feedback?: string | null
) {
  const approved = status === "APPROVED";
  return sendMail({
    to: toLeader,
    subject: approved
      ? `[SIH Sprint] Your team "${teamName}" was approved`
      : `[SIH Sprint] Your team "${teamName}" needs changes`,
    text: approved
      ? `Good news — your team "${teamName}" has been reviewed and approved by an admin.`
      : `Your team "${teamName}" was reviewed and not approved yet.${feedback ? ` Admin feedback: ${feedback}` : ""} Open the dashboard to review and resubmit.`
  });
}

export async function emailAnnouncement(toEmails: string[], title: string, body: string) {
  if (!toEmails.length) return { skipped: true as const, count: 0 };
  const unique = Array.from(new Set(toEmails.map((email) => email.trim().toLowerCase()).filter(Boolean)));

  const BATCH_SIZE = 40;
  let sentCount = 0;
  let anySkipped = false;

  for (let i = 0; i < unique.length; i += BATCH_SIZE) {
    const batch = unique.slice(i, i + BATCH_SIZE);
    const result = await sendMail({
      to: env.SMTP_USER,
      bcc: batch,
      subject: `[SIH Sprint] ${title}`,
      text: body
    });
    if (result.skipped) {
      anySkipped = true;
    } else {
      sentCount += batch.length;
    }
  }

  return { skipped: anySkipped && sentCount === 0, count: sentCount };
}
