import assert from "node:assert/strict";
import test from "node:test";
import { safeProjects, safeSkills, safeTimeline } from "./safe-content";
import { replaceDocumentImagesWithLinks, skillSignalContext } from "./site-context";

test("does not pass uncalibrated proficiency or priority numbers to portfolio AI", () => {
  const context = skillSignalContext({ name: "LlamaIndex", category: "GenAI", level: null, weight: null });
  assert.match(context, /No proficiency estimate has been provided/);
  assert.match(context, /AI priority has not been calibrated/);
  assert.doesNotMatch(context, /\b\d+\b/);
});

test("includes calibrated skill signals when they are explicitly set", () => {
  assert.match(skillSignalContext({ name: "Python", category: "Engineering", level: 90, weight: 5 }), /Public proficiency signal: 90.*Portfolio weight: 5/);
});

test("replaces inline document images with titled links and keeps actual images inline", () => {
  const answer = "![Resume caption](/api/files/resume-id) [![Linked resume caption](/api/files/resume-id)](/api/files/resume-id) ![Project diagram](/api/media/image-id)";
  const normalized = replaceDocumentImagesWithLinks(answer, [
    { title: "Rahul's Resume (PDF)", url: "/timeline#resume-downloads", fileUrl: "/api/files/resume-id" }
  ]);
  assert.equal(normalized, "[Rahul's Resume (PDF)](/api/files/resume-id) [Rahul's Resume (PDF)](/api/files/resume-id) ![Project diagram](/api/media/image-id)");
});

test("resolves image Markdown that points at an evidence page to that item's actual media URL", () => {
  const answer = "![Conceptual diagram](/project/agentic-commerce-platform#overview)";
  const normalized = replaceDocumentImagesWithLinks(answer, [
    { title: "Agentic Commerce platform", url: "/project/agentic-commerce-platform#overview", imageUrl: "/api/media/diagram-1" }
  ]);
  assert.equal(normalized, "![Conceptual diagram](/api/media/diagram-1)");
});

test("safe fallback keeps reviewed skills and project metrics when Neon is unavailable", () => {
  const names = safeSkills.map((skill) => skill.name);
  for (const name of ["LlamaIndex", "Hugging Face", "AI Observability"]) assert.ok(names.includes(name));
  for (const name of ["Docker", "MLOps", "HTML / CSS", "Problem Solving"]) assert.equal(names.includes(name), false);
  const metrics = (slug: string) => safeProjects.find((project) => project.slug === slug)?.metrics.map((metric) => metric.value) ?? [];
  assert.deepEqual(metrics("ticket-support-system-rag"), ["90K+", "30% lower", "20% faster"]);
  assert.deepEqual(metrics("ai-resume-matcher-platform"), ["50% higher", "25% improved", "6,200+", "Under 10 seconds"]);
  assert.deepEqual(metrics("askmax-document-rag"), []);
  assert.deepEqual(metrics("wind-speed-prediction-leap-green"), ["Nearly 30%", "Wind power forecasting"]);
});

test("safe fallback Journey also sorts newest first and matches the current four records", () => {
  const newestFirst = [...safeTimeline].sort((left, right) => right.sortOrder - left.sortOrder);
  assert.equal(newestFirst[0].title, "Senior AI Product Thinking");
  assert.deepEqual(newestFirst.map((item) => item.title), [
    "Senior AI Product Thinking",
    "RAG and AI Engineering",
    "Applied AI/ML Projects",
    "Computer Science Foundation and Leadership",
  ]);
  assert.match(newestFirst[2].description, /internship opportunity/);
  assert.doesNotMatch(newestFirst[2].description, /internship with/i);
});
