import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { canReadDatabase, markDatabaseUnavailable } from "@/lib/database-availability";
import { trashDriveAsset } from "@/lib/google-drive";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 60;

function isAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret) return false;
  const providedBytes = Buffer.from(supplied);
  const secretBytes = Buffer.from(secret);
  if (providedBytes.length !== secretBytes.length) return false;
  return timingSafeEqual(providedBytes, secretBytes);
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canReadDatabase()) return NextResponse.json({ error: "Interaction storage is unavailable." }, { status: 503 });
  const now = new Date();
  try {
    const expired = await prisma.jobFitInquiry.findMany({ where: { expiresAt: { lte: now } }, orderBy: { expiresAt: "asc" }, take: 1000, select: { id: true, sourceAsset: { select: { id: true, provider: true, externalId: true } }, briefAsset: { select: { id: true, provider: true, externalId: true } } } });
    let next = 0;
    let removed = 0;
    let failed = 0;
    const worker = async () => {
      while (next < expired.length) {
        const row = expired[next++];
        const assets = [row.sourceAsset, row.briefAsset].filter((asset): asset is NonNullable<typeof asset> => Boolean(asset));
        try {
          for (const asset of assets) if (asset.provider === "GOOGLE_DRIVE") await trashDriveAsset(asset.externalId);
          await prisma.$transaction(async (tx) => {
            await tx.jobFitInquiry.delete({ where: { id: row.id } });
            if (assets.length) await tx.mediaAsset.deleteMany({ where: { id: { in: assets.map((asset) => asset.id) } } });
          });
          removed += 1;
        } catch {
          failed += 1;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(5, expired.length) }, worker));
    const chats = await prisma.portfolioAssistantConversation.deleteMany({ where: { expiresAt: { lte: now } } });
    const remaining = await prisma.jobFitInquiry.count({ where: { expiresAt: { lte: now } } }) + await prisma.portfolioAssistantConversation.count({ where: { expiresAt: { lte: now } } });
    return NextResponse.json({ removedJobFit: removed, removedChats: chats.count, failed, remaining, capped: expired.length === 1000 }, { status: failed || remaining ? 503 : 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    markDatabaseUnavailable(error);
    return NextResponse.json({ error: "Interaction cleanup failed." }, { status: 503 });
  }
}
