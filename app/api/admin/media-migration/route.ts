import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { downloadDriveAsset, driveAuthorizationUrl, verifyDriveConnection } from "@/lib/google-drive";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 300;

function authorized(request: Request) {
  const expected = process.env.NEON_MEDIA_MIGRATION_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function digest(data: Uint8Array) {
  return createHash("sha256").update(data).digest("hex");
}

async function download(externalId: string, expectedSize?: number) {
  const response = await downloadDriveAsset(externalId);
  const data = Buffer.from(await response.arrayBuffer());
  if (!data.length || (expectedSize !== undefined && data.length !== expectedSize)) {
    throw new Error("Stored media size does not match its database record.");
  }
  return data;
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const requestBody = await request.json().catch(() => ({})) as { action?: string; clientIdHash?: string; clientSecretHash?: string };
    if (requestBody.action === "authorization-url") {
      const seed = `${Date.now()}.${randomBytes(16).toString("hex")}`;
      const state = `${seed}.${createHmac("sha256", process.env.NEON_MEDIA_MIGRATION_SECRET!).update(seed).digest("base64url")}`;
      return NextResponse.json({ url: driveAuthorizationUrl(state) }, { headers: { "Cache-Control": "no-store" } });
    }
    if (requestBody.action === "verify-auth") {
      const same = (value: string | undefined, candidate: string | undefined) => Boolean(value && candidate && digest(Buffer.from(value)) === candidate);
      return NextResponse.json({ clientIdMatches: same(process.env.GOOGLE_DRIVE_CLIENT_ID, requestBody.clientIdHash), clientSecretMatches: same(process.env.GOOGLE_DRIVE_CLIENT_SECRET, requestBody.clientSecretHash) }, { headers: { "Cache-Control": "no-store" } });
    }
    if (requestBody.action !== "copy") return NextResponse.json({ error: "Invalid migration action." }, { status: 400 });
    await prisma.$executeRawUnsafe('ALTER TYPE "MediaProvider" ADD VALUE IF NOT EXISTS \'NEON\'');
    await prisma.$executeRawUnsafe('ALTER TABLE "MediaAsset" ADD COLUMN IF NOT EXISTS "data" BYTEA');
    await prisma.$executeRawUnsafe('ALTER TABLE "MediaAsset" ADD COLUMN IF NOT EXISTS "optimizedImageData" BYTEA');
    await verifyDriveConnection();
    const assets = await prisma.mediaAsset.findMany({ orderBy: { id: "asc" }, select: { id: true, provider: true, externalId: true, size: true, optimizedImageExternalId: true } });
    let migrated = 0;
    let verified = 0;
    const failures: Array<{ id: string; reason: string }> = [];
    for (const asset of assets) {
      try {
        const existing = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset.id }, select: { data: true, optimizedImageData: true } });
        const original = existing.data ? Buffer.from(existing.data) : await download(asset.externalId, asset.size);
        if (original.length !== asset.size) throw new Error("Stored media size does not match its database record.");
        let optimized = existing.optimizedImageData ? Buffer.from(existing.optimizedImageData) : null;
        if (asset.optimizedImageExternalId && !optimized) optimized = await download(asset.optimizedImageExternalId);
        if (!existing.data || (optimized && !existing.optimizedImageData) || asset.provider !== "NEON") {
          await prisma.mediaAsset.update({ where: { id: asset.id }, data: { provider: "NEON", ...(!existing.data ? { data: original } : {}), ...(optimized && !existing.optimizedImageData ? { optimizedImageData: optimized } : {}) } });
          migrated++;
        }
        const stored = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset.id }, select: { data: true, optimizedImageData: true } });
        if (!stored.data || digest(stored.data) !== digest(original)) throw new Error("Database copy verification failed.");
        if (optimized && (!stored.optimizedImageData || digest(stored.optimizedImageData) !== digest(optimized))) throw new Error("Optimized image verification failed.");
        verified++;
      } catch (error) {
        failures.push({ id: asset.id, reason: error instanceof Error ? error.message : "Media copy failed." });
      }
    }
    const remaining = await prisma.mediaAsset.count({ where: { data: null } });
    const missingOptimized = await prisma.mediaAsset.count({ where: { optimizedImageExternalId: { not: null }, optimizedImageData: null } });
    if (!assets.length) failures.push({ id: "media", reason: "No legacy media assets were found in the production database." });
    if (!failures.length && !remaining && !missingOptimized) {
      await prisma.$executeRawUnsafe('ALTER TABLE "MediaAsset" ALTER COLUMN "externalId" DROP NOT NULL');
    }
    return NextResponse.json({ total: assets.length, migrated, verified, remaining, missingOptimized, failures }, { status: failures.length || remaining || missingOptimized ? 409 : 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Neon media migration failed.", error);
    return NextResponse.json({ error: "Neon media migration could not complete." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
