import { z } from "zod";

export const driveFolders = ["profile", "projects", "case-studies", "experiments", "blogs", "dashboards", "achievements", "resume", "cv", "supporting"] as const;
export const maxDriveUploadBytes = 100 * 1024 * 1024;
const optimizedImageFolders = ["profile", "projects", "case-studies", "experiments", "blogs", "dashboards", "achievements"];

export const driveUploadStartRequest = z.object({
  fileName: z.string().min(1).max(160),
  contentType: z.string().min(1).max(120),
  size: z.number().int().positive().max(maxDriveUploadBytes),
  folder: z.enum(driveFolders),
  optimizedFor: z.string().min(1).max(200).optional(),
}).superRefine((data, context) => {
  if (data.optimizedFor && (data.contentType !== "image/webp" || !optimizedImageFolders.includes(data.folder))) context.addIssue({ code: "custom", message: "Only portfolio WebP images can be linked as optimized variants." });
});

export const driveUploadStartResponse = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("drive"), uploadUrl: z.string().url(), folder: z.enum(driveFolders) }),
  z.object({ mode: z.literal("database") }),
]);

export const driveUploadCompleteRequest = z.object({
  externalId: z.string().min(1).max(200),
  folder: z.enum(driveFolders),
  size: z.number().int().positive().max(maxDriveUploadBytes),
  optimizedExternalId: z.string().min(1).max(200).optional(),
});

export const driveUploadCompleteResponse = z.object({ url: z.string().min(1), size: z.number().int().positive() });
