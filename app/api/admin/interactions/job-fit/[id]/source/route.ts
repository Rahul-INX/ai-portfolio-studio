import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { decryptJobFitData } from "@/lib/job-fit-data-crypto";
import { downloadDriveAsset } from "@/lib/google-drive";
import { canReadDatabase, markDatabaseUnavailable } from "@/lib/database-availability";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canReadDatabase()) return NextResponse.json({ error: "Interaction storage is unavailable." }, { status: 503 });
  const { id } = await params;
  try {
    const inquiry = await prisma.jobFitInquiry.findFirst({ where: { id, expiresAt: { gt: new Date() } }, include: { sourceAsset: true } });
    if (!inquiry?.fileName) return NextResponse.json({ error: "Original job description not found." }, { status: 404 });
    let bytes: Buffer;
    let contentType = inquiry.sourceContentType || "application/octet-stream";
    if (inquiry.sourceAsset) {
      if (inquiry.sourceAsset.data) {
        bytes = Buffer.from(inquiry.sourceAsset.data);
        contentType = inquiry.sourceAsset.contentType;
      } else {
      const response = await downloadDriveAsset(inquiry.sourceAsset.externalId);
      bytes = Buffer.from(await response.arrayBuffer());
      contentType = inquiry.sourceAsset.contentType;
      }
    } else if (inquiry.sourceEncryptedValue && inquiry.sourceIv && inquiry.sourceAuthTag) {
      bytes = Buffer.from(decryptJobFitData({ encryptedValue: inquiry.sourceEncryptedValue, iv: inquiry.sourceIv, authTag: inquiry.sourceAuthTag }), "base64");
    } else {
      return NextResponse.json({ error: "Original job description is unavailable." }, { status: 404 });
    }
    const body = new Uint8Array(bytes).buffer as ArrayBuffer;
    return new Response(body, { headers: { "Content-Type": contentType, "Content-Length": String(bytes.length), "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(inquiry.fileName)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    markDatabaseUnavailable(error);
    return NextResponse.json({ error: "Original job description is temporarily unavailable." }, { status: 503 });
  }
}
