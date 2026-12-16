import { canReadDatabase, markDatabaseUnavailable } from "@/lib/database-availability";
import { renderJobFitRecruiterBrief } from "@/lib/job-fit-brief";
import { decryptJobFitData, encryptJobFitData, jobFitSessionHash, jobFitShareTokenHash, newJobFitShareToken } from "@/lib/job-fit-data-crypto";
import type { JobFitIntelligenceResult } from "@/lib/job-fit-intelligence";
import { interactionExpiryFrom } from "@/lib/interaction-retention";
import { prisma } from "@/lib/prisma";

export type JobFitPersistedInquiry = {
  id: string;
  status: string;
  persisted: boolean;
  briefAvailable: boolean;
  sourceAvailable: boolean;
};

export function jobFitInquiryStatus(researchStatus: JobFitIntelligenceResult["research"]["status"]) {
  return researchStatus === "complete" ? "COMPLETE" : "CORE_COMPLETE";
}

export function jobFitEncryptedColumns(value: { encryptedValue: string; iv: string; authTag: string }) {
  return { jdEncryptedValue: value.encryptedValue, jdIv: value.iv, jdAuthTag: value.authTag };
}

export function jobFitSourceEncryptedColumns(value: { encryptedValue: string; iv: string; authTag: string }) {
  return { sourceEncryptedValue: value.encryptedValue, sourceIv: value.iv, sourceAuthTag: value.authTag };
}

function fitScoreProjection(result: JobFitIntelligenceResult) {
  const score = result.scoring?.fitScore;
  return Number.isInteger(score) && score >= 0 && score <= 100 ? score : null;
}

export function readAdminJobFitJd(value: { encryptedValue: string; iv: string; authTag: string } | null) {
  if (!value) return { jdText: null, jdTextUnavailable: false };
  try { return { jdText: decryptJobFitData(value), jdTextUnavailable: false }; }
  catch { return { jdText: null, jdTextUnavailable: true }; }
}

export function jobFitResearchCompletionStatus(status: JobFitIntelligenceResult["research"]["status"]) {
  return status === "complete" ? "COMPLETE" : "CORE_COMPLETE";
}

function fileSizeBand(bytes: number) {
  if (bytes <= 0) return "0 B";
  if (bytes <= 100 * 1024) return "1–100 KB";
  if (bytes <= 1024 * 1024) return "100 KB–1 MiB";
  if (bytes <= 4 * 1024 * 1024) return "1–4 MiB";
  return ">4 MiB";
}

async function saveJobFitBrief(inquiryId: string, result: JobFitIntelligenceResult) {
  try {
    const title = result.metadata.role?.replace(/[^a-z0-9]+/gi, "-").replace(/(^-|-$)/g, "").toLowerCase() || "role";
    const data = Buffer.from(renderJobFitRecruiterBrief(result));
    const asset = await prisma.mediaAsset.create({ data: { fileName: `job-fit-${title}-brief.md`, contentType: "text/markdown; charset=utf-8", size: data.length, data, folder: "supporting" } });
    await prisma.jobFitInquiry.update({ where: { id: inquiryId }, data: { briefAssetId: asset.id } });
    await prisma.jobFitStageEvent.create({ data: { inquiryId, stage: "recruiter-brief", status: "complete", detail: "A private, cited recruiter brief was saved in Neon." } });
    return true;
  } catch {
    // ponytail: the optional brief stays best-effort until a durable retry worker exists.
    return false;
  }
}

async function saveJobFitSource(inquiryId: string, attachment?: { fileName: string; contentType: string; data: Buffer }) {
  if (!attachment) return false;
  try {
    const asset = await prisma.mediaAsset.create({ data: { ...attachment, size: attachment.data.length, data: Uint8Array.from(attachment.data), folder: "supporting" } });
    await prisma.jobFitInquiry.update({ where: { id: inquiryId }, data: { sourceAssetId: asset.id } });
    await prisma.jobFitStageEvent.create({ data: { inquiryId, stage: "source-document", status: "complete", detail: "The original JD attachment was retained in Neon." } });
    return true;
  } catch {
    // ponytail: the encrypted JD remains available if the redundant source asset cannot be saved.
    return false;
  }
}

export async function persistJobFitInquiry(input: {
  sessionId: string;
  jdText: string;
  fileName?: string;
  attachment?: { fileName: string; contentType: string; data: Buffer };
  result: JobFitIntelligenceResult;
}): Promise<JobFitPersistedInquiry> {
  if (!canReadDatabase() || !process.env.JOB_FIT_DATA_ENCRYPTION_KEY) {
    return { id: crypto.randomUUID(), status: "CORE_COMPLETE", persisted: false, briefAvailable: false, sourceAvailable: false };
  }
  try {
    const encrypted = encryptJobFitData(input.jdText);
    const sourceEncrypted = input.attachment ? encryptJobFitData(input.attachment.data.toString("base64")) : null;
    const status = jobFitInquiryStatus(input.result.research.status);
    const inquiry = await prisma.jobFitInquiry.create({
      data: {
        sessionHash: jobFitSessionHash(input.sessionId),
        company: input.result.metadata.company,
        role: input.result.metadata.role,
        location: input.result.metadata.location,
        status,
        ...jobFitEncryptedColumns(encrypted),
        fileName: input.fileName,
        sourceContentType: input.attachment?.contentType,
        ...(sourceEncrypted ? jobFitSourceEncryptedColumns(sourceEncrypted) : {}),
        coreResult: input.result,
        fitScore: fitScoreProjection(input.result),
        expiresAt: interactionExpiryFrom(),
        ...(status === "COMPLETE" ? { completedAt: new Date() } : {}),
        events: { create: [
          { stage: "intake", status: "complete", detail: "JD parsed and retained securely." },
          { stage: "portfolio-evidence", status: "complete", detail: "Requirement-level portfolio evidence was collected." },
          { stage: "research", status: input.result.research.status, detail: input.result.research.note },
          ...(input.attachment ? [{ stage: "source-document", status: "complete", detail: "The original JD attachment was retained in encrypted database storage." }] : []),
        ] },
      },
    });
    await saveJobFitSource(inquiry.id, input.attachment);
    return { id: inquiry.id, status: inquiry.status, persisted: true, briefAvailable: true, sourceAvailable: Boolean(input.attachment) };
  } catch (error) {
    markDatabaseUnavailable(error);
    return { id: crypto.randomUUID(), status: "CORE_COMPLETE", persisted: false, briefAvailable: false, sourceAvailable: false };
  }
}

export async function persistFailedJobFitInquiry(input: {
  sessionId: string;
  jdText: string;
  fileName?: string;
  attachment?: { fileName: string; contentType: string; data: Buffer };
  metadata?: { company?: string | null; role?: string | null; location?: string | null };
  failureStage?: "evaluation" | "document-parse" | "input-validation";
  reason: string;
}): Promise<JobFitPersistedInquiry> {
  if (!canReadDatabase() || !process.env.JOB_FIT_DATA_ENCRYPTION_KEY) {
    return { id: crypto.randomUUID(), status: "FAILED", persisted: false, briefAvailable: false, sourceAvailable: false };
  }
  try {
    const encrypted = encryptJobFitData(input.jdText);
    const sourceEncrypted = input.attachment ? encryptJobFitData(input.attachment.data.toString("base64")) : null;
    const inquiry = await prisma.jobFitInquiry.create({
      data: {
        sessionHash: jobFitSessionHash(input.sessionId), status: "FAILED", company: input.metadata?.company, role: input.metadata?.role, location: input.metadata?.location,
        ...jobFitEncryptedColumns(encrypted), fileName: input.fileName,
        sourceContentType: input.attachment?.contentType,
        ...(sourceEncrypted ? jobFitSourceEncryptedColumns(sourceEncrypted) : {}),
        expiresAt: interactionExpiryFrom(), completedAt: new Date(),
        events: { create: [
          { stage: "intake", status: input.failureStage === "document-parse" ? "failed" : "complete", detail: input.failureStage === "document-parse" ? "The accepted source file could not be parsed." : "JD parsed and retained securely." },
          ...(input.failureStage === "document-parse" ? [] : [{ stage: input.failureStage ?? "evaluation", status: "failed", detail: input.reason.slice(0, 240) }]),
          ...(input.attachment ? [{ stage: "source-document", status: "complete", detail: "The original JD attachment was retained in encrypted database storage." }] : [])
        ] }
      },
      select: { id: true, status: true }
    });
    const sourceAvailable = await saveJobFitSource(inquiry.id, input.attachment);
    return { id: inquiry.id, status: inquiry.status, persisted: true, briefAvailable: false, sourceAvailable: Boolean(input.attachment) && sourceAvailable };
  } catch (error) {
    markDatabaseUnavailable(error);
    return { id: crypto.randomUUID(), status: "FAILED", persisted: false, briefAvailable: false, sourceAvailable: false };
  }
}

export async function persistRejectedJobFitUpload(input: { sessionId: string; fileName: string; contentType: string; size: number; reason: string }) {
  if (!canReadDatabase() || !process.env.JOB_FIT_DATA_ENCRYPTION_KEY) return false;
  try {
    await prisma.jobFitInquiry.create({ data: {
      sessionHash: jobFitSessionHash(input.sessionId), status: "FAILED", fileName: input.fileName,
      sourceContentType: input.contentType || "application/octet-stream", fileSizeBand: fileSizeBand(input.size),
      expiresAt: interactionExpiryFrom(), completedAt: new Date(),
      events: { create: [{ stage: "intake", status: "failed", detail: input.reason }] }
    } });
    return true;
  } catch (error) { markDatabaseUnavailable(error); return false; }
}

export async function beginJobFitResearch(inquiryId: string) {
  if (!canReadDatabase()) return null;
  try {
    const inquiry = await prisma.jobFitInquiry.update({ where: { id: inquiryId }, data: { status: "RESEARCHING" }, select: { company: true, role: true, location: true, coreResult: true } });
    await prisma.jobFitStageEvent.create({ data: { inquiryId, stage: "research", status: "running", detail: "Collecting current company, role, and market evidence." } });
    return { ...inquiry, coreResult: inquiry.coreResult as unknown as JobFitIntelligenceResult };
  } catch (error) { markDatabaseUnavailable(error); return null; }
}

export async function finishJobFitResearch(inquiryId: string, research: JobFitIntelligenceResult["research"]) {
  if (!canReadDatabase()) return false;
  try {
    const inquiry = await prisma.jobFitInquiry.findUnique({ where: { id: inquiryId }, select: { coreResult: true } });
    if (!inquiry?.coreResult) return false;
    const core = inquiry.coreResult as unknown as JobFitIntelligenceResult;
    const status = jobFitResearchCompletionStatus(research.status);
    const result = { ...core, research };
    await prisma.jobFitInquiry.update({ where: { id: inquiryId }, data: { status, coreResult: result, fitScore: fitScoreProjection(result), researchResult: research, ...(status === "COMPLETE" ? { completedAt: new Date() } : {}) } });
    await prisma.jobFitStageEvent.create({ data: { inquiryId, stage: "research", status: research.status, detail: research.note } });
    await saveJobFitBrief(inquiryId, result);
    return true;
  } catch (error) { markDatabaseUnavailable(error); return false; }
}

export async function getJobFitInquiry(inquiryId: string, sessionId: string) {
  if (!canReadDatabase() || !process.env.JOB_FIT_DATA_ENCRYPTION_KEY) return null;
  try {
    return await prisma.jobFitInquiry.findFirst({
      where: { id: inquiryId, sessionHash: jobFitSessionHash(sessionId), expiresAt: { gt: new Date() } },
      include: { events: { orderBy: { createdAt: "asc" } }, chats: { orderBy: { createdAt: "asc" } }, briefAsset: { select: { id: true, fileName: true, contentType: true, size: true } }, sourceAsset: { select: { id: true, fileName: true, contentType: true, size: true } } },
    });
  } catch (error) { markDatabaseUnavailable(error); return null; }
}

export async function appendJobFitChatMessage(inquiryId: string, role: "user" | "assistant", content: string, citations?: string[]) {
  if (!canReadDatabase() || !process.env.JOB_FIT_DATA_ENCRYPTION_KEY) return;
  try { await prisma.jobFitChatMessage.create({ data: { inquiryId, role, content, citations } }); }
  catch (error) { markDatabaseUnavailable(error); }
}

export async function listAdminJobFitInquiries() {
  if (!canReadDatabase()) return null;
  try {
    const now = new Date();
    const [total, completed, inquiries] = await Promise.all([
      prisma.jobFitInquiry.count({ where: { expiresAt: { gt: now } } }),
      prisma.jobFitInquiry.count({ where: { status: "COMPLETE", expiresAt: { gt: now } } }),
      prisma.jobFitInquiry.findMany({ where: { expiresAt: { gt: now } }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, company: true, role: true, location: true, status: true, createdAt: true, completedAt: true, expiresAt: true, pinnedAt: true, publicApprovedAt: true } }),
    ]);
    return { total, completed, inquiries };
  } catch (error) { markDatabaseUnavailable(error); return null; }
}

export async function getAdminJobFitInquiry(inquiryId: string) {
  if (!canReadDatabase() || !process.env.JOB_FIT_DATA_ENCRYPTION_KEY) return null;
  try {
    const inquiry = await prisma.jobFitInquiry.findFirst({ where: { id: inquiryId, expiresAt: { gt: new Date() } }, include: { events: { orderBy: { createdAt: "asc" } }, chats: { orderBy: { createdAt: "asc" } }, briefAsset: { select: { id: true, fileName: true, contentType: true, size: true } }, sourceAsset: { select: { id: true, fileName: true, contentType: true, size: true } } } });
    if (!inquiry) return null;
    const jd = inquiry.jdEncryptedValue && inquiry.jdIv && inquiry.jdAuthTag ? readAdminJobFitJd({ encryptedValue: inquiry.jdEncryptedValue, iv: inquiry.jdIv, authTag: inquiry.jdAuthTag }) : readAdminJobFitJd(null);
    return { ...inquiry, ...jd };
  } catch (error) { markDatabaseUnavailable(error); return null; }
}

export async function createJobFitShareLink(inquiryId: string, sessionId: string) {
  const inquiry = await getJobFitInquiry(inquiryId, sessionId);
  if (!inquiry) return null;
  try {
    const token = newJobFitShareToken(); const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1_000);
    await prisma.jobFitShareLink.create({ data: { inquiryId: inquiry.id, tokenHash: jobFitShareTokenHash(token), expiresAt } });
    return { token, expiresAt };
  } catch (error) { markDatabaseUnavailable(error); return null; }
}

export async function getPublicJobFitShare(token: string) {
  if (!canReadDatabase() || !process.env.JOB_FIT_DATA_ENCRYPTION_KEY) return null;
  try {
    const link = await prisma.jobFitShareLink.findFirst({ where: { tokenHash: jobFitShareTokenHash(token), expiresAt: { gt: new Date() }, revokedAt: null, inquiry: { expiresAt: { gt: new Date() } } }, include: { inquiry: { select: { company: true, role: true, location: true, coreResult: true, createdAt: true } } } });
    if (!link?.inquiry.coreResult) return null;
    return { expiresAt: link.expiresAt, createdAt: link.inquiry.createdAt, company: link.inquiry.company, role: link.inquiry.role, location: link.inquiry.location, result: link.inquiry.coreResult as unknown as JobFitIntelligenceResult };
  } catch (error) { markDatabaseUnavailable(error); return null; }
}

export async function getPublicJobFitActivity() {
  if (!canReadDatabase()) return [];
  try {
    const rows = await prisma.jobFitInquiry.findMany({ where: { expiresAt: { gt: new Date() }, publicApprovedAt: { not: null }, role: { not: null } }, orderBy: { publicApprovedAt: "desc" }, select: { role: true, location: true }, take: 40 });
    const seen = new Set<string>();
    return rows.flatMap((row) => { const label = [row.role, row.location].filter(Boolean).join(" · "); if (!label || seen.has(label)) return []; seen.add(label); return [label]; }).slice(0, 8);
  } catch (error) { markDatabaseUnavailable(error); return []; }
}

export async function setJobFitPublicApproval(inquiryId: string, approved: boolean) {
  if (!canReadDatabase()) return null;
  try { return await prisma.jobFitInquiry.update({ where: { id: inquiryId }, data: { publicApprovedAt: approved ? new Date() : null }, select: { id: true, publicApprovedAt: true } }); }
  catch (error) { markDatabaseUnavailable(error); return null; }
}
