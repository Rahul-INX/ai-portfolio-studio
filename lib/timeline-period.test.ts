import assert from "node:assert/strict";
import test from "node:test";
import { futureTimelineYear } from "./timeline-period";

test("recognizes a clear leading year after the current year", () => {
  assert.equal(futureTimelineYear("2027", 2026), 2027);
  assert.equal(futureTimelineYear(" 2027 - 2028", 2026), 2027);
});

test("does not label current, past, or unstructured periods as future", () => {
  assert.equal(futureTimelineYear("2026 - Present", 2026), null);
  assert.equal(futureTimelineYear("2024 - 2025", 2026), null);
  assert.equal(futureTimelineYear("Building towards 2027", 2026), null);
  assert.equal(futureTimelineYear("2027 plan", 2027), null);
});
