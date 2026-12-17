import test from "node:test";
import assert from "node:assert/strict";
import { mediaCacheControl, mediaCdnCacheControl, mediaEtag, mediaNotModified } from "./media-cache";

test("public media stays in a private browser cache and must be revalidated", () => {
  assert.equal(mediaCacheControl(true), "private, max-age=0, must-revalidate");
  assert.equal(mediaCacheControl(false), "private, no-store");
});

test("only publicly referenced optimized images use a 60-second Vercel cache", () => {
  assert.equal(mediaCdnCacheControl(true), "max-age=60, must-revalidate");
  assert.equal(mediaCdnCacheControl(false), null);
});

test("media validators vary by asset version and representation", () => {
  assert.notEqual(mediaEtag("asset", 100, "original"), mediaEtag("asset", 100, "card"));
  assert.notEqual(mediaEtag("asset", 100, "card"), mediaEtag("asset", 101, "card"));
});

test("If-None-Match supports weak validators, lists, and wildcard", () => {
  const etag = mediaEtag("asset", 100, "card");
  assert.equal(mediaNotModified(new Request("https://example.test", { headers: { "If-None-Match": etag } }), etag), true);
  assert.equal(mediaNotModified(new Request("https://example.test", { headers: { "If-None-Match": `\"other\", ${etag.slice(2)}` } }), etag), true);
  assert.equal(mediaNotModified(new Request("https://example.test", { headers: { "If-None-Match": "*" } }), etag), true);
  assert.equal(mediaNotModified(new Request("https://example.test", { headers: { "If-None-Match": "\"other\"" } }), etag), false);
});
