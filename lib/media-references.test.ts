import test from "node:test";
import assert from "node:assert/strict";

test("public checks omit private reference queries while deletion counts all references", async () => {
  const calls: Array<{ model: string; where: Record<string, unknown> }> = [];
  let published = true;
  const prisma = Object.fromEntries(["project", "caseStudy", "experiment", "blog", "dashboard", "achievement", "portfolioDocument", "siteProfile", "certification", "jobFitInquiry"].map((model) => [model, {
    count: async ({ where }: { where: Record<string, unknown> }) => {
      calls.push({ model, where });
      if (model === "project") return where.visibility === "PUBLISHED" ? Number(published) : 2;
      if (model === "siteProfile" || model === "certification") return 1;
      return 0;
    },
  }]));
  (globalThis as unknown as { prisma: unknown }).prisma = prisma;
  const { mediaReferences } = await import("./media-references");
  const url = "/api/files/example";
  const publicResult = await mediaReferences(url, true);
  assert.equal(publicResult.public, 3);
  assert.equal(calls.length, 9);
  assert.equal(calls.some((call) => call.model === "jobFitInquiry"), false);
  published = false;
  assert.equal((await mediaReferences(url, true)).public, 2);
  published = true;
  calls.length = 0;
  const fullResult = await mediaReferences(url);
  assert.equal(fullResult.public, 3);
  assert.equal(fullResult.total, 4);
  assert.equal(calls.length, 16);
});
