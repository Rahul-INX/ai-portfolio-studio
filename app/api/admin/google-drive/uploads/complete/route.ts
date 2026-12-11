import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions, isAdminSession } from "@/lib/auth";
import { finalizeDriveUpload } from "@/lib/google-drive";
import { driveUploadCompleteRequest, driveUploadCompleteResponse } from "@/lib/google-drive-upload-contract";

export const maxDuration = 60;

export const runtime = "nodejs";
const schema = driveUploadCompleteRequest;

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminSession(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "The uploaded Drive file could not be verified." }, { status: 400 });
  try {
    const result = await finalizeDriveUpload({ externalId: parsed.data.externalId, folder: parsed.data.folder, expectedSize: parsed.data.size, optimizedExternalId: parsed.data.optimizedExternalId });
    return NextResponse.json(driveUploadCompleteResponse.parse({ url: result.url, size: result.asset.size }));
  }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "The Drive upload could not be finalized." }, { status: 502 }); }
}
