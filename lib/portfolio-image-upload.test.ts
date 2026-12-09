import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { isAnimatedPng, optimizePortfolioImageUpload } from "./portfolio-image-upload";

test("browser optimizer creates a smaller bounded WebP and closes the bitmap", async () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalDocument = globalThis.document;
  let closed = false;
  let width = 0;
  let height = 0;
  let encodedSize = 100;
  Object.defineProperty(globalThis, "createImageBitmap", { configurable: true, value: async () => ({ width: 1200, height: 600, close: () => { closed = true; } }) });
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({
    get width() { return width; }, set width(value: number) { width = value; },
    get height() { return height; }, set height(value: number) { height = value; },
    getContext: () => ({ imageSmoothingQuality: "low", drawImage: () => undefined }),
    toBlob: (callback: BlobCallback) => callback(new Blob([new Uint8Array(encodedSize)], { type: "image/webp" })),
  }) } });
  try {
    const source = new File([new Uint8Array(1000)], "portrait.jpg", { type: "image/jpeg", lastModified: 123 });
    const result = await optimizePortfolioImageUpload(source);
    assert.ok(result);
    assert.equal(result.type, "image/webp");
    assert.equal(result.name, "portrait-optimized.webp");
    assert.equal(result.size, 100);
    assert.equal(width, 960);
    assert.equal(height, 480);
    assert.equal(closed, true);
    encodedSize = 1000;
    assert.equal(await optimizePortfolioImageUpload(source), null);
  } finally {
    Object.defineProperty(globalThis, "createImageBitmap", { configurable: true, value: originalCreateImageBitmap });
    Object.defineProperty(globalThis, "document", { configurable: true, value: originalDocument });
  }
});

test("animated PNG is preserved without decoding", async () => {
  const bytes = new Uint8Array(20);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  bytes.set([0, 0, 0, 8, 97, 99, 84, 76], 8);
  const file = new File([bytes], "animation.png", { type: "image/png" });
  assert.equal(await isAnimatedPng(file), true);
  assert.equal(await optimizePortfolioImageUpload(file), null);
});

test("unsupported files are not converted and static PNG is not mistaken for animation", async () => {
  assert.equal(await optimizePortfolioImageUpload(new File([new Uint8Array(20)], "animation.gif", { type: "image/gif" })), null);
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#abcdef" } }).png().toBuffer();
  assert.equal(await isAnimatedPng(new Blob([png])), false);
});
