import test from "node:test";
import assert from "node:assert/strict";
import { encryptApiKey } from "./ai-key-crypto";

test("Drive downloads share refreshes and recover from a rejected token", async () => {
  process.env.AI_KEYS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.GOOGLE_DRIVE_CLIENT_ID = "test-client";
  process.env.GOOGLE_DRIVE_CLIENT_SECRET = "test-secret";
  process.env.GOOGLE_DRIVE_REDIRECT_URI = "http://localhost/callback";
  const connection = { ...encryptApiKey("refresh"), rootFolderId: "root", folderIds: {} };
  (globalThis as unknown as { prisma: unknown }).prisma = { driveConnection: { findUnique: async () => connection } };
  let refreshes = 0;
  let rejectNext = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.origin === "https://oauth2.googleapis.com" && url.pathname === "/token") {
      refreshes++;
      return Response.json({ access_token: `token-${refreshes}`, expires_in: 3600 });
    }
    if (rejectNext) { rejectNext = false; return new Response(null, { status: 401 }); }
    return new Response("image");
  };
  try {
    const { downloadDriveAsset } = await import("./google-drive");
    await Promise.all([downloadDriveAsset("one"), downloadDriveAsset("two")]);
    assert.equal(refreshes, 1);
    rejectNext = true;
    assert.equal((await downloadDriveAsset("three")).status, 200);
    assert.equal(refreshes, 2);
  } finally { globalThis.fetch = originalFetch; }
});
