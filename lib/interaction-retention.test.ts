import assert from "node:assert/strict";
import test from "node:test";
import { interactionExpiryFrom } from "@/lib/interaction-retention";

test("expires after 18 calendar months while preserving UTC time", () => {
  assert.equal(interactionExpiryFrom(new Date("2024-01-31T12:34:56.789Z")).toISOString(), "2025-07-31T12:34:56.789Z");
});

test("clamps month-end dates to the last day of the expiry month", () => {
  assert.equal(interactionExpiryFrom(new Date("2024-08-31T12:34:56.789Z")).toISOString(), "2026-02-28T12:34:56.789Z");
});

test("keeps a leap-day day number when the expiry month supports it", () => {
  assert.equal(interactionExpiryFrom(new Date("2024-02-29T12:34:56.789Z")).toISOString(), "2025-08-29T12:34:56.789Z");
});
