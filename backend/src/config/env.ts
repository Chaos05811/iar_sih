import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().default(4000),
  FRONTEND_ORIGIN: z.string().default("http://localhost:5173"),
  AUTH_BYPASS_ENABLED: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
  DEV_USER_FIREBASE_UID: z.string().default("dev-admin"),
  DEV_USER_EMAIL: z.string().email().default("admin@iar.ac.in"),
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  GOOGLE_APPLICATION_CREDENTIALS: z.string().optional(),
  CONFIRM_FIRESTORE_RESET: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
  APP_CHECK_ENABLED: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
  RESEND_API_KEY: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM_NAME: z.string().optional(),
  AWS_REGION: z.string().default("ap-south-1"),
  AWS_S3_BUCKET: z.string().default("sih-2026"),
  /** Local/dev only — prod EC2 should use the instance IAM role (default credential chain). */
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  /** Amplify SPA CDN — CloudFront dist id (preferred for BytesDownloaded/Uploaded). */
  AWS_CLOUDFRONT_DISTRIBUTION_ID: z.string().optional(),
  /** Fallback Amplify Hosting app id when CloudFront id is unknown. */
  AWS_AMPLIFY_APP_ID: z.string().optional(),
  /** CloudFront metrics live in us-east-1 regardless of app region. */
  AWS_CLOUDFRONT_METRICS_REGION: z.string().default("us-east-1")
});

export const env = envSchema.parse(process.env);

export function corsOrigins() {
  return env.FRONTEND_ORIGIN.split(",").map((origin) => origin.trim()).filter(Boolean);
}
