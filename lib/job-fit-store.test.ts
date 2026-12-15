import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { jobFitEncryptedColumns, jobFitInquiryStatus, jobFitResearchCompletionStatus, jobFitSourceEncryptedColumns, readAdminJobFitJd } from "@/lib/job-fit-store";
import { encryptJobFitData } from "@/lib/job-fit-data-crypto";

test("keeps admin inquiry readable when its JD was encrypted with a retired key", () => {
  const previousKey = process.env.JOB_FIT_DATA_ENCRYPTION_KEY;
  try {
    process.env.JOB_FIT_DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    const encrypted = encryptJobFitData("private JD");
    process.env.JOB_FIT_DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    assert.deepEqual(readAdminJobFitJd(encrypted), { jdText: null, jdTextUnavailable: true });
    assert.deepEqual(readAdminJobFitJd(null), { jdText: null, jdTextUnavailable: false });
  } finally {
    if (previousKey === undefined) delete process.env.JOB_FIT_DATA_ENCRYPTION_KEY;
    else process.env.JOB_FIT_DATA_ENCRYPTION_KEY = previousKey;
  }
});

test("marks only successful cited research as a completed Job Fit inquiry", () => {
  assert.equal(jobFitInquiryStatus("complete"), "COMPLETE");
  assert.equal(jobFitInquiryStatus("failed"), "CORE_COMPLETE");
  assert.equal(jobFitInquiryStatus("not-configured"), "CORE_COMPLETE");
});

test("maps encrypted values to the dedicated Job Fit database columns", () => {
  assert.deepEqual(jobFitEncryptedColumns({ encryptedValue: "ciphertext", iv: "iv", authTag: "tag" }), {
    jdEncryptedValue: "ciphertext", jdIv: "iv", jdAuthTag: "tag",
  });
});

test("keeps a private encrypted copy of the original JD attachment", () => {
  assert.deepEqual(jobFitSourceEncryptedColumns({ encryptedValue: "ciphertext", iv: "iv", authTag: "tag" }), {
    sourceEncryptedValue: "ciphertext", sourceIv: "iv", sourceAuthTag: "tag",
  });
});

test("research status cannot claim completion before cited research completes", () => {
  assert.equal(jobFitResearchCompletionStatus("complete"), "COMPLETE");
  assert.equal(jobFitResearchCompletionStatus("failed"), "CORE_COMPLETE");
  assert.equal(jobFitResearchCompletionStatus("not-configured"), "CORE_COMPLETE");
});
