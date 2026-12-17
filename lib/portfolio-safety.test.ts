import assert from "node:assert/strict";
import test from "node:test";
import { normalizePortfolioText, portfolioSafetyPrompt, redactPortfolioSource, refinePortfolioText, reviewPortfolioSource } from "./portfolio-safety";

function projectDraft() {
  return {
    kind: "project" as const,
    title: "A retrieval support workflow",
    subtitle: "A reviewable system for support teams",
    summary: "Built a retrieval workflow that surfaces useful prior resolutions for support teams.",
    description: "The workflow retrieves relevant source material and presents grounded suggestions for operator review.",
    businessImpact: "Operators can inspect grounded guidance before responding.",
    techStack: ["TypeScript"],
    metrics: [],
    architectureCanvas: { layers: ["Retrieval", "Review"], principles: ["Ground responses in sources"], riskControls: ["Human review"] },
    tags: ["RAG", "Workflow design"],
    reviewNotes: ["Confirm the public wording."],
  };
}

test("redacts direct identifiers and owner-marked organization terms before an AI review", () => {
  const result = redactPortfolioSource(
    "At Acme Labs, email jane@example.com about ticket INC-12345 or call +91 98765 43210. https://internal.example.com",
    ["Acme Labs"],
  );
  assert.doesNotMatch(result.text, /Acme Labs|jane@example\.com|INC-12345|98765|internal\.example/i);
  assert.match(result.text, /redacted organization detail|redacted email|redacted identifier/i);
});

test("normalization and redaction preserve Markdown structure", () => {
  const markdown = "## Retrieval flow\n\n- **Ingest** source documents\n- Review linked evidence";
  assert.equal(normalizePortfolioText(`  ${markdown}\n\n`), markdown);
  assert.equal(redactPortfolioSource(markdown).text, markdown);
});

test("generated Markdown survives safety redaction before it reaches the editor", async () => {
  const description = "## Evidence retrieval\n\n- Index source documents\n- Show linked evidence for review";
  const review = await reviewPortfolioSource(
    { source: "A support workflow with source documents and linked evidence for review.", kind: "project" },
    async (_prompt, schema) => {
      const value = { ...projectDraft(), description };
      return { provider: "GEMINI" as const, model: "test-model", value: schema.parse(value), text: "" };
    },
  );

  assert.equal(review.draft.kind, "project");
  if (review.draft.kind === "project") assert.equal(review.draft.description, description);
});

test("keeps a generated draft editable but strips an owner-marked company name from the result", async () => {
  const review = await reviewPortfolioSource(
    { source: "I improved an Acme Labs support workflow using retrieval.", kind: "project", restrictedTerms: ["Acme Labs"] },
    async () => ({
      provider: "GEMINI" as const,
      model: "test-model",
      value: {
        ...projectDraft(),
        title: "Acme Labs retrieval workflow",
        summary: "Built a retrieval workflow for Acme Labs support teams that surfaces prior resolutions.",
        tags: ["RAG", "Acme Labs"],
        reviewNotes: ["Confirm the summary contains no client-specific details."],
      },
      text: "",
    }),
  );
  if (review.draft.kind !== "project") throw new Error("Expected project draft");
  assert.doesNotMatch(`${review.draft.title} ${review.draft.summary} ${review.draft.tags.join(" ")}`, /Acme Labs/i);
  assert.equal(review.requiresOwnerReview, true);
});

test("redacts, deduplicates, and caps provider arrays before validating the final draft", async () => {
  const review = await reviewPortfolioSource(
    { source: "A technical workflow using retrieval and observability for safer support.", kind: "project", restrictedTerms: ["Acme Labs"] },
    async (_prompt, schema) => {
      const value = {
        ...projectDraft(),
        title: "A retrieval support workflow",
        summary: "Built a retrieval workflow that surfaces useful prior resolutions for support teams.",
        tags: ["RAG", "Acme Labs", "Acme Labs", "distributed systems", "observability", "data systems", "privacy"],
        reviewNotes: ["Confirm the public description is accurate.", "Review the security wording.", "Check the deployment details.", "Verify the performance claim.", "Confirm ownership of the work.", "Review any remaining private details."],
      };
      assert.doesNotThrow(() => schema.parse(value));
      return { provider: "GEMINI" as const, model: "test-model", value, text: "" };
    },
  );

  assert.deepEqual(review.draft.tags, ["RAG", "[redacted organization detail]", "distributed systems", "observability", "data systems"]);
  assert.equal(review.draft.reviewNotes.length, 5);
  assert.doesNotMatch(JSON.stringify(review.draft), /Acme Labs/i);
});

test("extracts the complete field structure for each portfolio kind", async () => {
  const drafts = [
    {
      kind: "project",
      title: "Grounded support workflow",
      subtitle: "A reviewable retrieval system for support teams",
      summary: "Built a retrieval workflow that gives support teams grounded, reviewable guidance from verified knowledge sources.",
      description: "## Problem\nSupport operators needed reliable context.\n\n## System\nThe workflow retrieves source material, assembles evidence, and presents suggestions for human review.",
      businessImpact: "Operators can review grounded guidance before responding, reducing unsupported answers in the described workflow.",
      techStack: ["TypeScript", "PostgreSQL"],
      metrics: [{ label: "Verified sources", value: "24 sources" }],
      architectureCanvas: { layers: ["Source intake", "Retrieval", "Operator review"], principles: ["Ground responses in sources"], riskControls: ["Human review before sending"] },
      tags: ["RAG", "Workflow design"],
      reviewNotes: ["Verify the claimed source count before publishing."],
    },
    {
      kind: "case-study",
      title: "Support workflow case study",
      summary: "A case study of improving how support operators find and review relevant guidance.",
      problem: "Operators lacked a reliable way to find relevant prior resolutions.",
      context: "The team used existing support records and knowledge sources.",
      approach: "A retrieval flow assembled matching context for a human reviewer.",
      businessValue: "The workflow made suggested responses easier to inspect before use.",
      tags: ["Retrieval"],
      reviewNotes: ["Confirm the outcome with the project owner."],
    },
    {
      kind: "experiment",
      title: "Retrieval quality experiment",
      summary: "An experiment testing whether retrieval can improve grounded support guidance.",
      hypothesis: "Providing relevant source context will make suggestions easier to verify.",
      method: "Compare the retrieved context with the source material used by reviewers.",
      findings: "The available notes describe a human review step but provide no measured results.",
      nextStep: "Measure retrieval relevance on an approved evaluation set.",
      metrics: [],
      tags: ["Evaluation"],
      reviewNotes: ["Add measured findings before presenting quantitative claims."],
    },
    {
      kind: "blog",
      title: "Designing grounded support workflows",
      excerpt: "A practical look at retrieving evidence and keeping a human review step in AI support workflows.",
      content: "## Start with the source\n\nA grounded workflow should retrieve material that reviewers can inspect.\n\n## Keep review visible\n\nThe operator should be able to verify guidance before it is used.",
      seoTitle: "Grounded AI Support Workflow Design",
      seoSummary: "Learn how source retrieval and human review can make AI support workflows easier to inspect.",
      tags: ["AI systems"],
      reviewNotes: ["Review the article for claims beyond the supplied notes."],
    },
    {
      kind: "dashboard",
      title: "Support workflow dashboard",
      summary: "A dashboard for reviewing retrieval coverage and operator feedback across the support workflow.",
      tags: ["Analytics"],
      reviewNotes: ["Add a public embed URL manually if one is available."],
    },
  ] as const;

  for (const value of drafts) {
    const kind = value.kind;
    const review = await reviewPortfolioSource(
      { source: "A source description with enough grounded technical detail for a complete public draft.", kind },
      async (prompt, schema) => {
        const parsed = schema.parse(value);
        assert.ok(Object.keys(parsed as object).length > 0);
        assert.match(prompt.system, new RegExp(kind === "project" ? "architecture" : kind === "case-study" ? "business value" : kind === "experiment" ? "hypothesis" : kind === "blog" ? "article" : "dashboard", "i"));
        return { provider: "GEMINI" as const, model: "test-model", value: parsed, text: "" };
      },
    );

    assert.equal(review.draft.kind, kind);
    assert.deepEqual(Object.keys(review.draft).sort(), Object.keys(value).sort());
  }
  assert.match(portfolioSafetyPrompt("project"), /overview[\s\S]*impact[\s\S]*metrics[\s\S]*architecture/i);
});

test("redacts nested project fields and caps every structured list before final validation", async () => {
  const value = {
    kind: "project",
    title: "Grounded support workflow",
    subtitle: "A reviewable retrieval system for support teams",
    summary: "Built a retrieval workflow that gives support teams grounded, reviewable guidance from verified knowledge sources.",
    description: "The Acme Labs workflow retrieves source material and presents grounded suggestions for operator review.",
    businessImpact: "Operators can review grounded guidance before responding, reducing unsupported answers in the described workflow.",
    techStack: ["TypeScript", "PostgreSQL", "Python", "FastAPI", "React", "Next.js", "Redis", "Neon", "Prisma", "Docker", "Kubernetes", "OpenTelemetry", "Playwright"],
    metrics: ["one", "two", "three", "four", "five", "six", "seven"].map((value) => ({ label: `Metric ${value} Acme Labs`, value: `${value} source-backed result` })),
    architectureCanvas: {
      layers: Array.from({ length: 10 }, (_, index) => `Acme Labs stage ${index + 1}`),
      principles: Array.from({ length: 10 }, (_, index) => `Design principle ${index + 1}`),
      riskControls: Array.from({ length: 10 }, (_, index) => `Risk control ${index + 1}`),
    },
    tags: ["RAG", "AI systems", "Support", "Evaluation", "Workflow", "Retrieval"],
    reviewNotes: ["Confirm the source list.", "Check the system sequence.", "Verify the stated impact.", "Review public wording.", "Confirm ownership.", "Check for missing evidence."],
  };
  const review = await reviewPortfolioSource(
    { source: "A technical workflow using retrieval, source evidence, and operator review.", kind: "project", restrictedTerms: ["Acme Labs"] },
    async (_prompt, schema) => {
      const parsed = schema.parse(value);
      assert.ok(Object.keys(parsed as object).length > 0);
      return { provider: "GEMINI" as const, model: "test-model", value: parsed, text: "" };
    },
  );

  assert.doesNotMatch(JSON.stringify(review.draft), /Acme Labs/i);
  assert.equal(review.draft.tags.length, 5);
  if (review.draft.kind !== "project") throw new Error("Expected project draft");
  assert.equal(review.draft.techStack.length, 12);
  assert.equal(review.draft.metrics.length, 5);
  assert.equal(review.draft.architectureCanvas.layers.length, 8);
  assert.equal(review.draft.architectureCanvas.principles.length, 8);
  assert.equal(review.draft.architectureCanvas.riskControls.length, 8);
  assert.equal(review.draft.reviewNotes.length, 5);
});

test("splits a project across parallel section schemas and sets its kind from the selected editor", async () => {
  const generated = { ...projectDraft(), kind: "Engineering" };
  const requestedFields: string[][] = [];
  let active = 0;
  let maximumActive = 0;
  const review = await reviewPortfolioSource(
    { source: "A detailed source description of a support search project and its workflow.", kind: "project" },
    async (prompt, schema) => {
      const fields = Object.keys((prompt.jsonSchema as { properties: Record<string, unknown> }).properties);
      requestedFields.push(fields);
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await Promise.resolve();
      active -= 1;
      const group = Object.fromEntries(fields.map((field) => [field, generated[field as keyof typeof generated]]));
      return { provider: "GEMINI" as const, model: "test-model", value: schema.parse(group), text: "" };
    },
  );

  assert.equal(requestedFields.length, 2);
  assert.equal(maximumActive, 2);
  assert.ok(requestedFields.every((fields) => !fields.includes("kind")));
  assert.equal(new Set(requestedFields.flat()).size, Object.keys(generated).length - 1);
  assert.equal(review.draft.kind, "project");
});

test("retries one invalid section with field-path feedback", async () => {
  let calls = 0;
  const review = await reviewPortfolioSource(
    { source: "A detailed source description of a support search project and its workflow.", kind: "project" },
    async (prompt, schema) => {
      calls += 1;
      if (calls === 1) {
        schema.parse({});
      }
      const fields = Object.keys((prompt.jsonSchema as { properties: Record<string, unknown> }).properties);
      const group = Object.fromEntries(fields.map((field) => [field, projectDraft()[field as keyof ReturnType<typeof projectDraft>]]));
      return { provider: "GEMINI" as const, model: "test-model", value: schema.parse(group), text: "" };
    },
  );

  assert.equal(calls, 3);
  assert.equal(review.draft.kind, "project");
});

test("retries a draft when its required tags are empty", async () => {
  let tagAttempts = 0;
  const review = await reviewPortfolioSource(
    { source: "A detailed source description of a support search project and its workflow.", kind: "project" },
    async (prompt, schema) => {
      const fields = Object.keys((prompt.jsonSchema as { properties: Record<string, unknown> }).properties);
      const group = Object.fromEntries(fields.map((field) => [field, projectDraft()[field as keyof ReturnType<typeof projectDraft>]]));
      if (fields.includes("tags") && tagAttempts++ === 0) group.tags = [];
      return { provider: "GEMINI" as const, model: "test-model", value: schema.parse(group), text: "" };
    },
  );

  assert.equal(tagAttempts, 2);
  assert.equal(review.draft.tags.length, 2);
});

test("refines one existing field while preserving its source facts and markdown", async () => {
  const source = "The TypeScript worker processes 24 approved guides. See [the source](https://example.test/docs).";
  const refined = await refinePortfolioText(
    { label: "Project description", value: source, context: { kind: "project", field: "description" } },
    async (prompt, schema) => {
      assert.match(prompt.system, /preserve[\s\S]*facts[\s\S]*numbers[\s\S]*links/i);
      assert.match(prompt.system, /concise|scannable/i);
      assert.match(prompt.system, /headings?|bullets?|Markdown/i);
      assert.match(prompt.system, /project description/i);
      assert.match(prompt.messages[0].content, /24 approved guides/);
      const value = { text: "A TypeScript worker processes 24 approved guides. [Read the source](https://example.test/docs)." };
      return { provider: "GEMINI" as const, model: "test-model", value: schema.parse(value), text: "" };
    },
  );

  assert.match(refined.text, /TypeScript/);
  assert.match(refined.text, /24 approved guides/);
  assert.match(refined.text, /https:\/\/example\.test\/docs/);
});

test("retries refinement that drops source numbers or link targets", async () => {
  const outputs = ["Processed 240 guides. [Docs](https://example.test/other).", "Processed 24 guides. [Docs](https://example.test/docs)."];
  let calls = 0;
  const result = await refinePortfolioText(
    { label: "Description", value: "Processed 24 guides. [Docs](https://example.test/docs).", context: { kind: "project", field: "description" } },
    async (_prompt, schema) => ({ provider: "GEMINI" as const, model: "test", value: schema.parse({ text: outputs[calls++] }), text: "" }),
  );
  assert.equal(calls, 2);
  assert.match(result.text, /24 guides/);
  assert.match(result.text, /https:\/\/example\.test\/docs/);
});

test("rejects refinement that keeps dropping a source fact after retry", async () => {
  let calls = 0;
  await assert.rejects(refinePortfolioText(
    { label: "Description", value: "Processed 24 guides.", context: { kind: "project", field: "description" } },
    async (_prompt, schema) => { calls += 1; return { provider: "GEMINI" as const, model: "test", value: schema.parse({ text: "Processed many guides." }), text: "" }; },
  ), /preserve every source number or link/);
  assert.equal(calls, 2);
});

test("accepts a bare source URL converted into a Markdown link without its sentence period", async () => {
  const refined = await refinePortfolioText(
    { label: "Description", value: "See https://example.test/docs.", context: { kind: "project", field: "description" } },
    async (_prompt, schema) => ({ provider: "GEMINI" as const, model: "test", value: schema.parse({ text: "See [the docs](https://example.test/docs)." }), text: "" }),
  );
  assert.match(refined.text, /\]\(https:\/\/example\.test\/docs\)/);
});
