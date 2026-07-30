import { getStorage } from "firebase-admin/storage";

const BUCKET_NAME = "iar-sih.firebasestorage.app";
export const MAX_PRESENTATION_BYTES = 25 * 1024 * 1024;

const ALLOWED_PRESENTATION_MIME = new Set([
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation"
]);

export function presentationBucket() {
  return getStorage().bucket(BUCKET_NAME);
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
  const file = presentationBucket().file(storagePath);
  const [uploadUrl] = await file.getSignedUrl({
    version: "v4",
    action: "write",
    expires: Date.now() + 15 * 60 * 1000,
    contentType: mimeType
  });
  return { uploadUrl, storagePath };
}

export async function createPresentationDownloadUrl(storagePath: string) {
  const file = presentationBucket().file(storagePath);
  const [downloadUrl] = await file.getSignedUrl({
    version: "v4",
    action: "read",
    expires: Date.now() + 60 * 60 * 1000
  });
  return downloadUrl;
}

export async function verifyPresentationFile(storagePath: string, maxBytes: number) {
  const file = presentationBucket().file(storagePath);
  const [meta] = await file.getMetadata();
  const size = Number(meta.size || 0);
  return size > 0 && size <= maxBytes;
}

export async function deletePresentationFile(storagePath: string) {
  await presentationBucket().file(storagePath).delete({ ignoreNotFound: true });
}
