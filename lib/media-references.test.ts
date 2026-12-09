import test from "node:test";
import assert from "node:assert/strict";

test("public checks omit private reference queries while deletion counts all references", async () => {
  const calls: Array<{ model: string; where: Record<string, unknown> }> = [];
  let published = true;
  const prisma = Object.fromEntries(["project", "caseStudy", "experiment", "blog", "dashboard", "achievement", "portfolioDocument", "siteProfile", "certification", "jobFitInquiry"].map((model) => [model, {
    count: async ({ where }: { where: Record<string, unknown> }) => {
      calls.push({ model, where });
      if (model === "project") return where.visibility === "PUBLISHED" ? Number(published) : 2;
      return 0;
    },
  }]));
  (globalThis as unknown as { prisma: unknown }).prisma = prisma;
  const { mediaReferences } = await import("./media-references");
  const url = "/api/media/example";
  const publicResult = await mediaReferences(url, true);
  assert.equal(publicResult.public, 1);
  assert.equal(calls.length, 9);
  assert.equal(calls.some((call) => call.model === "jobFitInquiry"), false);
  published = false;
  assert.equal((await mediaReferences(url, true)).public, 0);
  published = true;
  calls.length = 0;
  const fullResult = await mediaReferences(url);
  assert.equal(fullResult.public, 1);
  assert.equal(fullResult.total, 2);
  assert.equal(calls.length, 18);
});
