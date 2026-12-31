import assert from "node:assert/strict";
import test from "node:test";
import { isVisualRequest, selectAssistantMedia } from "./assistant-media";

const items = [
  { title: "AI Resume Matcher", url: "/project/resume#overview", imageUrl: "/api/media/resume", mediaCaption: "Resume Matcher interface screenshot" },
  { title: "Commerce Platform", url: "/project/commerce#overview", imageUrl: "/api/media/commerce", mediaCaption: "Commerce architecture diagram" }
];

test("selects the matching screenshot for a fused project name", () => {
  assert.equal(selectAssistantMedia("show me the resumematcher screenshot", [], items)?.imageUrl, "/api/media/resume");
});

test("resolves a follow-up from earlier user context, not the current page", () => {
  assert.equal(selectAssistantMedia("show me that image", [{ role: "user", content: "Tell me about the Commerce Platform" }], items)?.imageUrl, "/api/media/commerce");
});

test("does not choose an unrelated image for an ambiguous request", () => {
  assert.equal(selectAssistantMedia("show me an image", [], items), undefined);
});

test("a named project request takes precedence over prior conversation", () => {
  assert.equal(selectAssistantMedia("show me the image for Resume Matcher", [{ role: "user", content: "Commerce Platform" }], items)?.imageUrl, "/api/media/resume");
});

test("follow-up uses the most recent user topic", () => {
  const history = [{ role: "user" as const, content: "Commerce Platform" }, { role: "user" as const, content: "Tell me about Resume Matcher" }];
  assert.equal(selectAssistantMedia("show me that image", history, items)?.imageUrl, "/api/media/resume");
});

test("normal questions about image processing keep the conversational answer path", () => {
  assert.equal(isVisualRequest("Explain the image processing pipeline in AskMax"), false);
  assert.equal(isVisualRequest("Show me the image for AskMax"), true);
});

test("does not describe a screenshot as an architecture diagram", () => {
  assert.equal(selectAssistantMedia("show me the Resume Matcher architecture diagram", [], items), undefined);
});

test("recognizes the published Resume Matcher screenshot title and caption", () => {
  const published = [{ title: "AI-Driven Resume Matching & Candidate Control Center", url: "/project/ai-resume-matcher-platform#overview", imageUrl: "/api/media/resume", mediaCaption: "Resume Matcher Control Center screenshot showing a sample candidate comparison for a Senior Backend Engineer role, with matching dimensions, scores, and career progression." }];
  assert.equal(selectAssistantMedia("Show me the Resume Matcher screenshot inline, with its caption", [], published)?.imageUrl, "/api/media/resume");
});
