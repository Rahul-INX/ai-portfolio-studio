import { readApiResponse } from "@/lib/api-response";
import { optimizePortfolioImageUpload } from "@/lib/portfolio-image-upload";

export type MediaFolder = "profile" | "projects" | "case-studies" | "experiments" | "blogs" | "dashboards" | "achievements" | "resume" | "cv" | "supporting";

export async function uploadPortfolioMedia(file: File, folder: MediaFolder, fallbackEndpoint: "/api/media" | "/api/document-upload") {
  const caption = window.prompt("Add a caption describing what this media shows or contains:")?.trim();
  if (!caption) return null;
  const optimizedFile = await optimizePortfolioImageUpload(file);
  if (fallbackEndpoint === "/api/document-upload") {
    const form = new FormData(); form.append("file", file); form.append("caption", caption);
    const payload = await readApiResponse<{ url?: string }>(await fetch(fallbackEndpoint, { method: "POST", body: form }));
    return payload.url ?? null;
  }
  const form = new FormData();
  form.append("file", optimizedFile ?? file);
  form.append("folder", folder);
  form.append("caption", caption);
  const payload = await readApiResponse<{ url?: string }>(await fetch("/api/media", { method: "POST", body: form }));
  return payload.url ?? null;
}
