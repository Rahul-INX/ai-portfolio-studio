import { readApiResponse } from "@/lib/api-response";
import { optimizePortfolioImageUpload } from "@/lib/portfolio-image-upload";

export type MediaFolder = "profile" | "projects" | "case-studies" | "experiments" | "blogs" | "dashboards" | "achievements" | "resume" | "cv" | "supporting";

async function databaseFallback(file: File, endpoint: "/api/media" | "/api/document-upload") {
  const form = new FormData(); form.append("file", file);
  const payload = await readApiResponse<{ url?: string }>(await fetch(endpoint, { method: "POST", body: form }));
  return payload.url ?? null;
}

export async function uploadPortfolioMedia(file: File, folder: MediaFolder, fallbackEndpoint: "/api/media" | "/api/document-upload") {
  const optimizedFile = await optimizePortfolioImageUpload(file);
  if (fallbackEndpoint === "/api/document-upload") return databaseFallback(file, fallbackEndpoint);
  const form = new FormData();
  form.append("file", optimizedFile ?? file);
  form.append("folder", folder);
  const payload = await readApiResponse<{ url?: string }>(await fetch("/api/media", { method: "POST", body: form }));
  return payload.url ?? null;
}
