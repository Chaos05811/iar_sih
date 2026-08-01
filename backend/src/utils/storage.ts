import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env.js";

export const MAX_PRESENTATION_BYTES = 25 * 1024 * 1024;

const ALLOWED_PRESENTATION_MIME = new Set([
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation"
]);

let s3Client: S3Client | null = null;

function getS3() {
  if (!s3Client) {
    // WHEN_REQUIRED: newer SDK defaults add checksum headers that break browser
    // PUT to a presigned URL (client only sends Content-Type).
    s3Client = new S3Client({
      region: env.AWS_REGION,
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED"
    });
  }
  return s3Client;
}

function bucketName() {
  return env.AWS_S3_BUCKET;
}

export function isAllowedPresentationMime(mimeType: string) {
  return ALLOWED_PRESENTATION_MIME.has(mimeType);
}

export function sanitizePresentationFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

export async function createPresentationUploadUrl(
  teamId: string,
  fileName: string,
  mimeType: string
) {
  const safeName = sanitizePresentationFileName(fileName);
  const storagePath = `teams/${teamId}/presentation/${Date.now()}-${safeName}`;
  const command = new PutObjectCommand({
    Bucket: bucketName(),
    Key: storagePath,
    ContentType: mimeType
  });
  const uploadUrl = await getSignedUrl(getS3(), command, { expiresIn: 15 * 60 });
  return { uploadUrl, storagePath };
}

export async function createPresentationDownloadUrl(storagePath: string) {
  const command = new GetObjectCommand({
    Bucket: bucketName(),
    Key: storagePath
  });
  return getSignedUrl(getS3(), command, { expiresIn: 60 * 60 });
}

export async function verifyPresentationFile(storagePath: string, maxBytes: number) {
  try {
    const meta = await getS3().send(
      new HeadObjectCommand({
        Bucket: bucketName(),
        Key: storagePath
      })
    );
    const size = Number(meta.ContentLength ?? 0);
    return size > 0 && size <= maxBytes;
  } catch {
    return false;
  }
}

export async function deletePresentationFile(storagePath: string) {
  try {
    await getS3().send(
      new DeleteObjectCommand({
        Bucket: bucketName(),
        Key: storagePath
      })
    );
  } catch {
    // ignore missing / delete errors (same spirit as GCS ignoreNotFound)
  }
}
