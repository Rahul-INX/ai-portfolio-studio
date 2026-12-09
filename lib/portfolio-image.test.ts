import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { portfolioImage, portfolioImageOrOriginal } from "./portfolio-image";

for (const format of ["jpeg", "png"] as const) {
  test(`${format} becomes a bounded WebP without altering its input`, async () => {
    const input = await sharp({ create: { width: 1200, height: 600, channels: 4, background: "#12ab34" } })[format]().toBuffer();
    const before = Buffer.from(input);
    const output = await portfolioImage(input);
    assert.ok(output);
    const metadata = await sharp(output).metadata();
    assert.equal(metadata.format, "webp");
    assert.equal(metadata.width, 960);
    assert.equal(metadata.height, 480);
    assert.deepEqual(input, before);
  });
}

test("small images are not enlarged", async () => {
  const input = await sharp({ create: { width: 480, height: 240, channels: 3, background: "#12ab34" } }).png().toBuffer();
  const output = await portfolioImage(input);
  assert.ok(output);
  const metadata = await sharp(output).metadata();
  assert.equal(metadata.width, 480);
  assert.equal(metadata.height, 240);
});

test("unsupported formats and conversion failures preserve original bytes", async () => {
  const input = Buffer.from("not an image");
  assert.strictEqual(await portfolioImageOrOriginal(input), input);
});
