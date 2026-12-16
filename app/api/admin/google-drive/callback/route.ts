import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { exchangeDriveCode, saveDriveConnection } from "@/lib/google-drive";

export const runtime = "nodejs";

function validState(state: string) {
  const [timestamp, nonce, signature, extra] = state.split(".");
  const secret = process.env.NEON_MEDIA_MIGRATION_SECRET;
  if (!secret || !timestamp || !nonce || !signature || extra || Date.now() - Number(timestamp) > 10 * 60_000 || Date.now() < Number(timestamp)) return false;
  const seed = `${timestamp}.${nonce}`;
  const expected = createHmac("sha256", secret).update(seed).digest();
  const supplied = Buffer.from(signature, "base64url");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  if (!validState(state)) return NextResponse.json({ error: "The authorization request expired or was invalid." }, { status: 400 });
  if (!code) return NextResponse.json({ error: "Google authorization was not completed." }, { status: 400 });
  try {
    await saveDriveConnection(await exchangeDriveCode(code));
    return NextResponse.redirect(new URL("/admin?media-migration=connected", request.url));
  } catch {
    return NextResponse.json({ error: "The Google account could not be reconnected." }, { status: 502 });
  }
}
