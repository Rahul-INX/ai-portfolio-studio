import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions, isAdminSession } from "@/lib/auth";
import { getAdminInteraction } from "@/lib/admin-interactions";
import { getAdminJobFitInquiry } from "@/lib/job-fit-store";

export async function GET(_request: Request, { params }: { params: Promise<{ type: string; id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminSession(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { type, id } = await params;
  if (type !== "job-fit" && type !== "portfolio-chat") return NextResponse.json({ error: "Interaction not found." }, { status: 404 });
  if (type === "job-fit") {
    const inquiry = await getAdminJobFitInquiry(id);
    if (!inquiry) return NextResponse.json({ error: "Interaction not found, expired, or unavailable." }, { status: 404 });
    const excluded = new Set(["jdEncryptedValue", "jdIv", "jdAuthTag", "sourceEncryptedValue", "sourceIv", "sourceAuthTag", "sourceAssetId", "briefAssetId", "sourceAsset", "briefAsset", "sessionHash", "contactEmail"]);
    const safe = Object.fromEntries(Object.entries(inquiry).filter(([key]) => !excluded.has(key)));
    const { sourceAsset, briefAsset } = inquiry;
    return NextResponse.json({ type, createdAt: safe.createdAt, inquiry: { ...safe, sourceAsset: sourceAsset ? { fileName: sourceAsset.fileName, contentType: sourceAsset.contentType, size: sourceAsset.size } : null, briefAsset: briefAsset ? { fileName: briefAsset.fileName } : null } }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const record = await getAdminInteraction(type, id);
  if (!record) return NextResponse.json({ error: "Interaction not found, expired, or unavailable." }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  return NextResponse.json(record, { headers: { "Cache-Control": "private, no-store" } });
}
