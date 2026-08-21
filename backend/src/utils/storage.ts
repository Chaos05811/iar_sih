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

/** Official sprint deck — private object; signed GET only via the API. */
export const PPT_TEMPLATE_STORAGE_PATH = "ppt_template/SIH-SPRINT-2026.pptx";
export const PPT_TEMPLATE_FILE_NAME = "SIH-SPRINT-2026.pptx";
const PPT_TEMPLATE_MIME =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** Venue allocation sheet — private object; signed GET only via the API. */
export const VENUE_SHEET_STORAGE_PATH = "venue/venue.xlsx";
export const VENUE_SHEET_FILE_NAME = "venue.xlsx";
const VENUE_SHEET_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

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

function presentationExtension(originalFileName?: string | null) {
  const match = String(originalFileName || "").match(/(\.pptx?)$/i);
  return match ? match[1].toLowerCase() : ".pptx";
}

/** Zip/download name: team name + original ppt/pptx extension. */
export function presentationExportFileName(
  teamName: string,
  originalFileName?: string | null,
  used?: Set<string>
) {
  const ext = presentationExtension(originalFileName);
  let base = sanitizePresentationFileName(String(teamName || "team")).replace(/\.pptx?$/i, "");
  if (!base) base = "team";
  let name = `${base}${ext}`;
  if (used) {
    let n = 2;
    while (used.has(name.toLowerCase())) {
      name = `${base}-${n}${ext}`;
      n += 1;
    }
    used.add(name.toLowerCase());
  }
  return name;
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

export async function createPresentationDownloadUrl(
  storagePath: string,
  opts?: { fileName?: string; mimeType?: string }
) {
  const safeName = opts?.fileName ? sanitizePresentationFileName(opts.fileName) : "";
  const command = new GetObjectCommand({
    Bucket: bucketName(),
    Key: storagePath,
    ...(opts?.mimeType ? { ResponseContentType: opts.mimeType } : {}),
    ...(safeName
      ? { ResponseContentDisposition: `attachment; filename="${safeName}"` }
      : {})
  });
  return getSignedUrl(getS3(), command, { expiresIn: 60 * 60 });
}

export async function createPptTemplateDownloadUrl() {
  return createPresentationDownloadUrl(PPT_TEMPLATE_STORAGE_PATH, {
    fileName: PPT_TEMPLATE_FILE_NAME,
    mimeType: PPT_TEMPLATE_MIME
  });
}

export async function createVenueSheetDownloadUrl() {
  return createPresentationDownloadUrl(VENUE_SHEET_STORAGE_PATH, {
    fileName: VENUE_SHEET_FILE_NAME,
    mimeType: VENUE_SHEET_MIME
  });
}

export async function getPresentationObject(storagePath: string) {
  return getS3().send(
    new GetObjectCommand({
      Bucket: bucketName(),
      Key: storagePath
    })
  );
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
