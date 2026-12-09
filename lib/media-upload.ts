import { readApiResponse } from "@/lib/api-response";
import { optimizePortfolioImageUpload } from "@/lib/portfolio-image-upload";

export type MediaFolder = "profile" | "projects" | "case-studies" | "experiments" | "blogs" | "dashboards" | "achievements" | "resume" | "cv" | "supporting";

async function databaseFallback(file: File, endpoint: "/api/media" | "/api/document-upload") {
  const form = new FormData(); form.append("file", file);
  const payload = await readApiResponse<{ url?: string }>(await fetch(endpoint, { method: "POST", body: form }));
  return payload.url ?? null;
}

async function startDriveUpload(file: File, folder: MediaFolder, optimizedFor?: string) {
  return readApiResponse<{ mode: "drive"; uploadUrl: string; folder: MediaFolder } | { mode: "database" }>(await fetch("/api/admin/google-drive/uploads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileName: file.name, contentType: file.type || "application/octet-stream", size: file.size, folder, ...(optimizedFor ? { optimizedFor } : {}) }) }));
}

async function sendDriveUpload(file: File, uploadUrl: string) {
  const upload = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream", "Content-Range": `bytes 0-${file.size - 1}/${file.size}` }, body: file });
  if (!upload.ok) throw new Error("Google Drive could not receive this upload. Please try again.");
  const driveFile = await upload.json() as { id?: string };
  if (!driveFile.id) throw new Error("Google Drive did not return the uploaded file.");
  return driveFile.id;
}

export async function uploadPortfolioMedia(file: File, folder: MediaFolder, fallbackEndpoint: "/api/media" | "/api/document-upload") {
  const optimizedFile = await optimizePortfolioImageUpload(file);
  const start = await startDriveUpload(file, folder);
  if (start.mode === "database") return databaseFallback(optimizedFile ?? file, fallbackEndpoint);
  const externalId = await sendDriveUpload(file, start.uploadUrl);
  let optimizedExternalId: string | undefined;
  if (optimizedFile) {
    try {
      const optimizedStart = await startDriveUpload(optimizedFile, folder, externalId);
      if (optimizedStart.mode === "drive") optimizedExternalId = await sendDriveUpload(optimizedFile, optimizedStart.uploadUrl);
    } catch { /* The original is still usable; finalization can create a server-side variant. */ }
  }
  const completed = await readApiResponse<{ url?: string }>(await fetch("/api/admin/google-drive/uploads/complete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ externalId, folder: start.folder, size: file.size, ...(optimizedExternalId ? { optimizedExternalId } : {}) }) }));
  return completed.url ?? null;
}
