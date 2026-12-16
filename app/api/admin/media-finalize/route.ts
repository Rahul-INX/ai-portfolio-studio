import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function authorized(request: Request) {
  const expected = process.env.NEON_MEDIA_MIGRATION_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const [{ total, missing }] = await prisma.$queryRawUnsafe<Array<{ total: bigint; missing: bigint }>>('SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE "data" IS NULL) AS missing FROM "MediaAsset"');
    const totalAssets = Number(total);
    const missingAssets = Number(missing);
    if (missingAssets) return NextResponse.json({ error: "Media byte verification is incomplete.", total: totalAssets, missing: missingAssets }, { status: 409 });
    await prisma.$executeRawUnsafe('ALTER TABLE "MediaAsset" ALTER COLUMN "data" SET NOT NULL');
    await prisma.$executeRawUnsafe('ALTER TABLE "MediaAsset" DROP COLUMN IF EXISTS "optimizedImageExternalId", DROP COLUMN IF EXISTS "externalId", DROP COLUMN IF EXISTS "provider"');
    await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS "DriveConnection"');
    await prisma.$executeRawUnsafe('DROP TYPE IF EXISTS "MediaProvider"');
    return NextResponse.json({ total: totalAssets, missing: 0, finalized: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Neon media schema finalization failed.", error);
    return NextResponse.json({ error: "Neon media schema could not be finalized." }, { status: 503 });
  }
}
