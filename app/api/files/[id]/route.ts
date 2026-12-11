import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions, isAdminSession } from "@/lib/auth";
import { mediaReferences } from "@/lib/media-references";
import { mediaCacheControl, mediaEtag, mediaNotModified } from "@/lib/media-cache";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function notFoundResponse() {
  return NextResponse.json({ error: "File not found." }, { status: 404, headers: { "Cache-Control": mediaCacheControl(false), "X-Content-Type-Options": "nosniff" } });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const url = `/api/files/${encodeURIComponent(id)}`;
    const file = await prisma.storedFile.findUnique({
      where: { id },
      select: {
        data: true,
        fileName: true,
        contentType: true,
        size: true,
        createdAt: true,
      },
    });

    if (!file) return notFoundResponse();
    const [session, references] = await Promise.all([getServerSession(authOptions), mediaReferences(url, true)]);
    if (!references.public && !isAdminSession(session)) return notFoundResponse();

    const disposition = file.contentType.startsWith("image/") ? "inline" : "attachment";
    const fileName = encodeURIComponent(file.fileName);
    const responseHeaders = new Headers({
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Content-Disposition": `${disposition}; filename*=UTF-8''${fileName}`,
      "Cache-Control": mediaCacheControl(references.public > 0),
      "Last-Modified": file.createdAt.toUTCString(),
      "X-Content-Type-Options": "nosniff",
    });
    if (references.public) {
      const etag = mediaEtag(id, file.size, `${file.contentType}-${file.createdAt.toISOString()}`);
      responseHeaders.set("ETag", etag);
      if (mediaNotModified(request, etag)) return new Response(null, { status: 304, headers: responseHeaders });
    }

    return new Response(file.data, { headers: responseHeaders });
  } catch (error) {
    console.error("Database file read failed", error);
    return NextResponse.json(
      { error: "The requested file is temporarily unavailable." },
      { status: 503 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminSession(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const url = `/api/files/${encodeURIComponent(id)}`;
  if ((await mediaReferences(url)).total) {
    return NextResponse.json({ error: "Remove this file from its content record before deleting it." }, { status: 409 });
  }

  try {
    await prisma.storedFile.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }
}
