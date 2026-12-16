import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions, isAdminSession } from "@/lib/auth";
import { downloadDriveAsset } from "@/lib/google-drive";
import { mediaReferences } from "@/lib/media-references";
import { mediaCacheControl, mediaEtag, mediaNotModified } from "@/lib/media-cache";
import { portfolioImageOrOriginal, supportsPortfolioImage } from "@/lib/portfolio-image";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function notFoundResponse() {
  return NextResponse.json({ error: "Media not found." }, { status: 404, headers: { "Cache-Control": mediaCacheControl(false), "X-Content-Type-Options": "nosniff" } });
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const asset = await prisma.mediaAsset.findUnique({ where: { id } });
  if (!asset || asset.trashedAt) return notFoundResponse();
  const url = `/api/media/${encodeURIComponent(id)}`;
  const [session, references] = await Promise.all([getServerSession(authOptions), mediaReferences(url, true)]);
  if (!references.public && !isAdminSession(session)) return notFoundResponse();
  const optimizedVariant = new URL(request.url).searchParams.get("variant") === "optimized";
  const etag = mediaEtag(asset.id, asset.size, `${asset.contentType}-${optimizedVariant ? "optimized" : "original"}`);
  const responseHeaders = new Headers({ "Cache-Control": mediaCacheControl(references.public > 0), "X-Content-Type-Options": "nosniff" });
  if (references.public) responseHeaders.set("ETag", etag);
  if (references.public && mediaNotModified(request, etag)) return new Response(null, { status: 304, headers: responseHeaders });
  try {
    if (asset.data) {
      const original = Buffer.from(asset.data);
      const optimized = optimizedVariant && supportsPortfolioImage(asset.contentType)
        ? asset.optimizedImageData ? Buffer.from(asset.optimizedImageData) : await portfolioImageOrOriginal(original)
        : original;
      const isOptimizedImage = optimizedVariant && supportsPortfolioImage(asset.contentType);
      responseHeaders.set("Content-Type", isOptimizedImage && optimized !== original ? "image/webp" : asset.contentType);
      responseHeaders.set("Content-Length", String(optimized.length));
      responseHeaders.set("Content-Disposition", asset.contentType.startsWith("image/") ? "inline" : `attachment; filename*=UTF-8''${encodeURIComponent(asset.fileName)}`);
      return new Response(new Uint8Array(optimized), { headers: responseHeaders });
    }
    if (optimizedVariant && supportsPortfolioImage(asset.contentType)) {
      if (asset.optimizedImageExternalId) {
        try {
          const derivative = await downloadDriveAsset(asset.optimizedImageExternalId);
          responseHeaders.set("Content-Type", "image/webp");
          responseHeaders.set("Content-Disposition", "inline");
          const size = derivative.headers.get("content-length");
          if (size) responseHeaders.set("Content-Length", size);
          return new Response(derivative.body, { headers: responseHeaders });
        } catch { /* The original remains the fallback if a stored variant is unavailable. */ }
      }
      const file = await downloadDriveAsset(asset.externalId);
      const original = Buffer.from(await file.arrayBuffer());
      const bytes = await portfolioImageOrOriginal(original);
      responseHeaders.set("Content-Type", bytes === original ? asset.contentType : "image/webp");
      responseHeaders.set("Content-Disposition", "inline");
      responseHeaders.set("Content-Length", String(bytes.length));
      return new Response(new Uint8Array(bytes), { headers: responseHeaders });
    }
    const file = await downloadDriveAsset(asset.externalId);
    responseHeaders.set("Content-Type", asset.contentType);
    responseHeaders.set("Content-Length", String(asset.size));
    responseHeaders.set("Content-Disposition", asset.contentType.startsWith("image/") ? "inline" : `attachment; filename*=UTF-8''${encodeURIComponent(asset.fileName)}`);
    return new Response(file.body, { headers: responseHeaders });
  } catch { return NextResponse.json({ error: "Media is temporarily unavailable." }, { status: 503 }); }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminSession(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const asset = await prisma.mediaAsset.findUnique({ where: { id } });
  if (!asset || asset.trashedAt) return NextResponse.json({ error: "Media not found." }, { status: 404 });
  if ((await mediaReferences(`/api/media/${encodeURIComponent(id)}`)).total) return NextResponse.json({ error: "Remove this media from its content record before deleting it." }, { status: 409 });
  try {
    if (asset.provider === "GOOGLE_DRIVE") {
      const { trashDriveAsset } = await import("@/lib/google-drive");
      if (asset.optimizedImageExternalId) await trashDriveAsset(asset.optimizedImageExternalId);
      await trashDriveAsset(asset.externalId);
    }
    await prisma.mediaAsset.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  }
  catch { return NextResponse.json({ error: "Media could not be removed from the database." }, { status: 503 }); }
}
