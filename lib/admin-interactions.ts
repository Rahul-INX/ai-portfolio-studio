import { canReadDatabase, markDatabaseUnavailable } from "@/lib/database-availability";
import { decryptPortfolioAssistantTurn } from "@/lib/portfolio-assistant-store";
import { getAdminJobFitInquiry } from "@/lib/job-fit-store";
import { mediaReferences } from "@/lib/media-references";
import { prisma } from "@/lib/prisma";

const pageSize = 50;
type Type = "job-fit" | "portfolio-chat";
type Seek = { createdAt: string; id: string } | null;
type Cursor = { jobFit: Seek; chat: Seek };
export type AdminInteractionType = Type;

function decodeCursor(value?: string): Cursor {
  if (!value) return { jobFit: null, chat: null };
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Cursor;
    for (const seek of [parsed.jobFit, parsed.chat]) if (seek && (!Number.isFinite(Date.parse(seek.createdAt)) || !seek.id)) throw new Error();
    return parsed;
  } catch { throw new Error("Invalid interaction cursor."); }
}

function after(seek: Seek) {
  if (!seek) return {};
  const createdAt = new Date(seek.createdAt);
  return { AND: [{ OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: seek.id } }] }] };
}

export async function listAdminInteractions(input: { type?: string; status?: string; q?: string; from?: string; to?: string; fileType?: string; scoreMin?: number; scoreMax?: number; cursor?: string }) {
  if (!canReadDatabase()) return null;
  const type = input.type === "job-fit" || input.type === "portfolio-chat" ? input.type : "all";
  const status = input.status && input.status !== "all" ? input.status.toUpperCase() : undefined;
  const q = input.q?.trim().slice(0, 100);
  const sessionQuery = q?.replace(/^VIS-/i, "");
  const fileType = input.fileType;
  const scoreFiltered = input.scoreMin !== undefined || input.scoreMax !== undefined;
  const from = input.from ? new Date(input.from) : undefined;
  const to = input.to ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(input.to) ? `${input.to}T23:59:59.999Z` : input.to) : undefined;
  if ((from && !Number.isFinite(from.valueOf())) || (to && !Number.isFinite(to.valueOf()))) throw new Error("Invalid date filter.");
  if (status && !["QUEUED", "CORE_COMPLETE", "RESEARCHING", "COMPLETE", "FAILED", "ACTIVE", "INTERRUPTED"].includes(status)) throw new Error("Invalid interaction status.");
  const now = new Date();
  const createdAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
  const decoded = decodeCursor(input.cursor);
  const jobFitBaseFilters = {
    expiresAt: { gt: now },
    ...(Object.keys(createdAt).length ? { createdAt } : {}),
    ...(status === "ACTIVE" || status === "INTERRUPTED" ? { id: "__no_job_fit_record__" } : status ? { status: status as "QUEUED" | "CORE_COMPLETE" | "RESEARCHING" | "COMPLETE" | "FAILED" } : {}),
    ...(fileType && fileType !== "all" ? { sourceContentType: fileType } : {}),
    ...(q ? { OR: [{ role: { contains: q, mode: "insensitive" as const } }, { company: { contains: q, mode: "insensitive" as const } }, { location: { contains: q, mode: "insensitive" as const } }, { fileName: { contains: q, mode: "insensitive" as const } }, ...(sessionQuery ? [{ sessionHash: { contains: sessionQuery.toLowerCase() } }] : [])] } : {}),
  };
  const jobFitFilters = {
    ...jobFitBaseFilters,
    ...(scoreFiltered ? { fitScore: { ...(input.scoreMin !== undefined ? { gte: input.scoreMin } : {}), ...(input.scoreMax !== undefined ? { lte: input.scoreMax } : {}) } } : {}),
  };
  const chatFilters = {
    expiresAt: { gt: now },
    ...(Object.keys(createdAt).length ? { createdAt } : {}),
    ...(status ? { status } : {}),
    ...(q ? { OR: [{ pagePath: { contains: q, mode: "insensitive" as const } }, ...(sessionQuery ? [{ sessionHash: { contains: sessionQuery.toLowerCase() } }] : [])] } : {}),
  };
  const jobFitWhere = { ...jobFitFilters, ...after(decoded.jobFit) };
  const chatWhere = { ...chatFilters, ...after(decoded.chat) };
  try {
    const [jobFitRows, chatRows, total, chats, jobFits, expiring, groupedScores] = await Promise.all([
      type === "portfolio-chat" ? [] : prisma.jobFitInquiry.findMany({ where: jobFitWhere, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize + 1, select: { id: true, role: true, company: true, location: true, status: true, fitScore: true, fileName: true, sourceContentType: true, fileSizeBand: true, sourceAssetId: true, sourceEncryptedValue: true, sessionHash: true, createdAt: true, expiresAt: true, _count: { select: { chats: true } } } }),
      type === "job-fit" || fileType || scoreFiltered ? [] : prisma.portfolioAssistantConversation.findMany({ where: chatWhere, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize + 1, select: { id: true, sessionHash: true, pagePath: true, status: true, turnCount: true, createdAt: true, expiresAt: true } }),
      Promise.all([type === "portfolio-chat" ? 0 : prisma.jobFitInquiry.count({ where: jobFitFilters }), type === "job-fit" || fileType || scoreFiltered ? 0 : prisma.portfolioAssistantConversation.count({ where: chatFilters })]),
      prisma.portfolioAssistantConversation.count({ where: { expiresAt: { gt: now } } }),
      prisma.jobFitInquiry.count({ where: { expiresAt: { gt: now } } }),
      prisma.jobFitInquiry.count({ where: { expiresAt: { gt: now, lte: new Date(now.getTime() + 30 * 86_400_000) } } }),
      type === "portfolio-chat" ? [] : prisma.jobFitInquiry.groupBy({ by: ["fitScore"], where: { ...jobFitBaseFilters, fitScore: { not: null } }, _count: { _all: true } })
    ]);
    const jobFit = jobFitRows.map((row) => ({ id: row.id, type: "job-fit" as const, title: row.role || "Job Fit review", company: row.company, pagePath: null, session: `VIS-${row.sessionHash.slice(0, 6).toUpperCase()}`, status: row.status, fitScore: row.fitScore, fileName: row.fileName, contentType: row.sourceContentType, fileSizeBand: row.fileSizeBand, sourceAvailable: Boolean(row.sourceAssetId || row.sourceEncryptedValue), count: row._count.chats, createdAt: row.createdAt, expiresAt: row.expiresAt }));
    const chat = chatRows.map((row) => ({ id: row.id, type: "portfolio-chat" as const, title: "Portfolio chat", company: null, pagePath: row.pagePath, session: `VIS-${row.sessionHash.slice(0, 6).toUpperCase()}`, status: row.status, fitScore: null, fileName: null, contentType: null, fileSizeBand: null, sourceAvailable: false, count: row.turnCount, createdAt: row.createdAt, expiresAt: row.expiresAt }));
    const merged = [...jobFit, ...chat].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.type.localeCompare(b.type) || b.id.localeCompare(a.id));
    const page = merged.slice(0, pageSize);
    const next = { ...decoded };
    for (const item of page) next[item.type === "job-fit" ? "jobFit" : "chat"] = { createdAt: item.createdAt.toISOString(), id: item.id };
    const hasMore = merged.length > pageSize || jobFitRows.length > pageSize || chatRows.length > pageSize;
    return {
      items: page,
      nextCursor: hasMore ? Buffer.from(JSON.stringify(next)).toString("base64url") : null,
      total: total[0] + total[1], chats, jobFits, expiring,
      scoreDistribution: groupedScores.flatMap(({ fitScore, _count }) => fitScore === null ? [] : [{ score: fitScore, count: _count._all }])
    };
  } catch (error) {
    if (error instanceof Error && /cursor|date filter/i.test(error.message)) throw error;
    markDatabaseUnavailable(error);
    return null;
  }
}

export async function getAdminInteraction(type: Type, id: string) {
  if (!canReadDatabase()) return null;
  if (type === "job-fit") return getAdminJobFitInquiry(id);
  try {
    const conversation = await prisma.portfolioAssistantConversation.findFirst({
      where: { id, expiresAt: { gt: new Date() } },
      include: { turns: { orderBy: { sequence: "asc" } } }
    });
    if (!conversation) return null;
    return {
      id: conversation.id, type, pagePath: conversation.pagePath, session: `VIS-${conversation.sessionHash.slice(0, 6).toUpperCase()}`,
      status: conversation.status, createdAt: conversation.createdAt, expiresAt: conversation.expiresAt,
      turns: conversation.turns.map((turn) => ({ id: turn.id, role: turn.role, content: decryptPortfolioAssistantTurn(turn.content), citations: turn.citations, provider: turn.provider, status: turn.status, createdAt: turn.createdAt }))
    };
  } catch (error) { markDatabaseUnavailable(error); return null; }
}

export async function deleteAdminInteraction(type: Type, id: string) {
  if (!canReadDatabase()) return "unavailable" as const;
  if (type === "portfolio-chat") {
    try {
      const deleted = await prisma.portfolioAssistantConversation.deleteMany({ where: { id } });
      return deleted.count ? "deleted" as const : "not-found" as const;
    } catch (error) {
      markDatabaseUnavailable(error);
      return "unavailable" as const;
    }
  }

  let inquiry: {
    id: string;
    briefAsset: { id: string } | null;
    sourceAsset: { id: string } | null;
  } | null;
  try {
    inquiry = await prisma.jobFitInquiry.findUnique({
      where: { id },
      select: {
        id: true,
        briefAsset: { select: { id: true } },
        sourceAsset: { select: { id: true } },
      },
    });
  } catch (error) {
    markDatabaseUnavailable(error);
    return "unavailable" as const;
  }
  if (!inquiry) return "not-found" as const;

  const assets = [inquiry.briefAsset, inquiry.sourceAsset].filter(
    (asset): asset is NonNullable<typeof asset> => Boolean(asset),
  );
  const removableAssets: typeof assets = [];
  try {
    for (const asset of assets) {
      const references = await mediaReferences(`/api/media/${encodeURIComponent(asset.id)}`);
      if (references.total <= 1) removableAssets.push(asset);
    }
  } catch (error) {
    markDatabaseUnavailable(error);
    return "unavailable" as const;
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.jobFitInquiry.delete({ where: { id } });
      if (removableAssets.length) {
        await tx.mediaAsset.deleteMany({ where: { id: { in: removableAssets.map((asset) => asset.id) } } });
      }
    });
    return "deleted" as const;
  } catch (error) {
    markDatabaseUnavailable(error);
    return "unavailable" as const;
  }
}
