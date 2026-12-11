import test from "node:test";
import assert from "node:assert/strict";
import { driveUploadCompleteRequest, driveUploadCompleteResponse, driveUploadStartRequest, driveUploadStartResponse } from "./google-drive-upload-contract";

test("upload contract keeps existing original and fallback requests valid", () => {
  assert.equal(driveUploadStartRequest.safeParse({ fileName: "photo.jpg", contentType: "image/jpeg", size: 1000, folder: "profile" }).success, true);
  assert.equal(driveUploadCompleteRequest.safeParse({ externalId: "original", folder: "profile", size: 1000 }).success, true);
  assert.deepEqual(driveUploadStartResponse.parse({ mode: "database" }), { mode: "database" });
});

test("upload contract accepts and constrains a browser WebP derivative", () => {
  assert.equal(driveUploadStartRequest.safeParse({ fileName: "photo-optimized.webp", contentType: "image/webp", size: 100, folder: "profile", optimizedFor: "original" }).success, true);
  assert.equal(driveUploadStartRequest.safeParse({ fileName: "photo.png", contentType: "image/png", size: 100, folder: "profile", optimizedFor: "original" }).success, false);
  assert.equal(driveUploadStartRequest.safeParse({ fileName: "photo.webp", contentType: "image/webp", size: 100, folder: "supporting", optimizedFor: "original" }).success, false);
  assert.deepEqual(driveUploadCompleteResponse.parse({ url: "/api/media/id", size: 1000 }), { url: "/api/media/id", size: 1000 });
  assert.equal(driveUploadCompleteRequest.safeParse({ externalId: "original", folder: "profile", size: 1000, optimizedExternalId: "variant" }).success, true);
  assert.equal(driveUploadStartResponse.safeParse({ mode: "drive", uploadUrl: "https://drive.test/upload", folder: "profile" }).success, true);
});
