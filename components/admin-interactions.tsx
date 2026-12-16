"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, MessageCircle, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { MarkdownText } from "@/components/markdown-text";
import type { JobFitIntelligenceResult } from "@/lib/job-fit-intelligence";

type Interaction = { id: string; type: "job-fit" | "portfolio-chat"; title: string; company: string | null; pagePath: string | null; session: string; status: string; fitScore: number | null; fileName: string | null; contentType: string | null; fileSizeBand: string | null; sourceAvailable: boolean; count: number; createdAt: string; expiresAt: string };
type ListResult = { items: Interaction[]; nextCursor: string | null; total: number; chats: number; jobFits: number; expiring: number; scoreDistribution: Array<{ score: number; count: number }> };
type Detail = { id: string; type: string; turns?: Array<{ role: string; content: string; citations: unknown; provider: string | null; status: string; createdAt: string }>; inquiry?: Record<string, unknown>; [key: string]: unknown };
type InteractionFilters = { type: string; status: string; fileType: string; from: string; to: string; search: string; scoreMin?: number; scoreMax?: number };
type CacheEntry<T> = { value: T; savedAt: number };

const cacheLifetimeMs = 60_000;
const maxCacheEntries = 8;
const inputClass = "h-11 w-full rounded-md border hairline bg-[var(--panel-strong)] px-3 text-sm text-[var(--foreground)]";
const dateLabel = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const titleCase = (value: string) => value.toLowerCase().replace(/(^|_)([a-z])/g, (_match, _sep, letter: string) => ` ${letter.toUpperCase()}`).trim();
const interactionKey = (item: Pick<Interaction, "type" | "id">) => `${item.type}:${item.id}`;

function filterCacheKey(filters: InteractionFilters) {
  return JSON.stringify({ ...filters, search: filters.search.trim().toLowerCase() });
}

function interactionParams(filters: InteractionFilters, cursor?: string) {
  const params = new URLSearchParams({ type: filters.type, status: filters.status });
  if (filters.search) params.set("q", filters.search);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.fileType !== "all") params.set("fileType", filters.fileType);
  if (filters.type !== "portfolio-chat" && filters.scoreMin !== undefined) params.set("scoreMin", String(filters.scoreMin));
  if (filters.type !== "portfolio-chat" && filters.scoreMax !== undefined) params.set("scoreMax", String(filters.scoreMax));
  if (cursor) params.set("cursor", cursor);
  return params;
}

function rememberCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T) {
  cache.delete(key);
  cache.set(key, { value, savedAt: Date.now() });
  while (cache.size > maxCacheEntries) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function cacheIsFresh<T>(entry: CacheEntry<T> | undefined) {
  return Boolean(entry && Date.now() - entry.savedAt < cacheLifetimeMs);
}

function ScoreDistribution({ scores, min, max }: { scores: ListResult["scoreDistribution"]; min?: number; max?: number }) {
  const buckets = Array.from({ length: 10 }, (_, index) => {
    const start = index * 10;
    const end = index === 9 ? 100 : start + 9;
    const count = scores.reduce((total, item) => total + (item.score >= start && item.score <= end ? item.count : 0), 0);
    return { start, end, count, selected: (min ?? 0) <= end && (max ?? 100) >= start };
  });
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.count));

  return <div className="min-w-0" aria-label="Fit Check score distribution">
    <p className="text-xs font-semibold">Score distribution <span className="font-normal text-[var(--muted)]">· all matching Fit Checks</span></p>
    {buckets.some((bucket) => bucket.count > 0) ? <div role="list" className="mt-2 grid grid-cols-10 gap-1">
      {buckets.map((bucket) => <div key={bucket.start} role="listitem" aria-label={`Scores ${bucket.start} to ${bucket.end}: ${bucket.count} Fit Checks`} className="min-w-0 text-center">
        <span className="block truncate text-[10px] text-[var(--muted)]">{bucket.count}</span>
        <div className="flex h-14 items-end justify-center"><span aria-hidden className={`block w-full max-w-5 rounded-t-sm ${bucket.selected ? "bg-[var(--accent)]" : "bg-[var(--line)]"}`} style={{ height: bucket.count ? `${Math.max(10, bucket.count / peak * 100)}%` : "2px" }} /></div>
        <span className="block text-[9px] text-[var(--muted)]">{bucket.start}</span>
      </div>)}
    </div> : <p className="mt-2 text-xs text-[var(--muted)]">No scored Fit Checks match these filters yet.</p>}
  </div>;
}

function FitCheckAudit({ result }: { result: JobFitIntelligenceResult }) {
  const dimensions = Array.isArray(result.audit?.dimensions) ? result.audit.dimensions : [];
  const requirements = Array.isArray(result.requirementEvidence) ? result.requirementEvidence : [];
  const citations = Array.isArray(result.research?.citations) ? result.research.citations : [];
  const insights = Array.isArray(result.research?.insights) ? result.research.insights : [];
  const covered = requirements.filter((item) => item.evidence?.length).length;
  const sourceCount = new Set(requirements.flatMap((item) => item.evidence?.map((source) => source.url) ?? [])).size;
  const fitScore = Number.isInteger(result.scoring?.fitScore) && result.scoring.fitScore >= 0 && result.scoring.fitScore <= 100 ? result.scoring.fitScore : null;
  const totalWeight = dimensions.reduce((total, item) => total + (Number.isFinite(item.weight) ? item.weight : 0), 0);

  return <section className="space-y-4" aria-label="Fit Check score audit">
    <div className="rounded-xl border hairline bg-[var(--surface-support)] p-4 sm:p-5">
      <p className="eyebrow">Portfolio evidence fit</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <p className="text-4xl font-semibold tracking-tight text-[var(--accent)]">{fitScore ?? "—"}<span className="ml-1 text-base font-medium text-[var(--muted)]">/100</span></p>
        {typeof result.audit?.fitLabel === "string" && <span className="rounded-full border hairline px-3 py-1 text-sm font-medium">{result.audit.fitLabel}</span>}
      </div>
      <p className="mt-2 text-xs text-[var(--muted)]">Portfolio evidence alignment, not a hiring probability.</p>
      {result.summary && <p className="mt-3 text-sm leading-6">{result.summary}</p>}
    </div>

    {dimensions.length > 0 && <section aria-labelledby="fit-score-breakdown">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 id="fit-score-breakdown" className="font-semibold">Weighted score breakdown</h3><p className="text-xs text-[var(--muted)]">{dimensions.length} dimensions · {totalWeight} total weight</p></div>
      <p className="mt-1 text-xs text-[var(--muted)]">Overall score = rounded weighted average: sum(score × weight) ÷ sum(weights).</p>
      <ul className="mt-3 space-y-3">
        {dimensions.map((dimension) => {
          const score = Number.isFinite(dimension.score) ? Math.max(0, Math.min(100, dimension.score)) : 0;
          const signals = Array.isArray(dimension.matchedSignals) ? dimension.matchedSignals : [];
          const dimensionEvidence = new Map(requirements.filter((requirement) => requirement.requirement === dimension.name).flatMap((requirement) => Array.isArray(requirement.evidence) ? requirement.evidence : []).map((source) => [source.url, source]));
          return <li key={`${dimension.category}-${dimension.name}`} className="rounded-lg border hairline p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"><h4 className="text-sm font-semibold">{dimension.name}</h4><span className="text-xs text-[var(--muted)]">{dimension.score}/100 · {Number.isFinite(dimension.weight) ? `weight ${dimension.weight}%` : "weight unavailable"}</span></div>
            <div role="progressbar" aria-label={`${dimension.name} score`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--line)]"><span aria-hidden className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${score}%` }} /></div>
            <p className="mt-2 text-sm leading-5">{dimension.rationale}</p>
            <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-[var(--muted)]"><span>{titleCase(String(dimension.priority ?? "unknown"))} priority</span><span>{titleCase(String(dimension.status ?? "unknown"))}</span><span>{dimension.category}</span></div>
            {signals.length > 0 && <p className="mt-2 text-xs text-[var(--muted)]"><span className="font-semibold">Matched signals:</span> {signals.join(" · ")}</p>}
            {dimension.evidenceStandard && <p className="mt-2 text-xs text-[var(--muted)]"><span className="font-semibold">Evidence standard:</span> {dimension.evidenceStandard}</p>}
            {dimensionEvidence.size > 0 && <details className="mt-2"><summary className="cursor-pointer text-xs font-medium">Inspect {dimensionEvidence.size} linked source{dimensionEvidence.size === 1 ? "" : "s"}</summary><ul className="mt-2 space-y-2">{Array.from(dimensionEvidence.values()).map((source) => <li key={source.url} className="border-l-2 border-[var(--accent)] pl-3"><a href={source.url} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-[var(--accent)] hover:underline">{source.title}</a>{source.excerpt && <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{source.excerpt}</p>}</li>)}</ul></details>}
          </li>;
        })}
      </ul>
    </section>}

    {requirements.length > 0 && <section className="rounded-lg border hairline p-3" aria-label="Requirement evidence coverage">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-semibold">Requirement evidence</h3><span className="text-xs text-[var(--muted)]">{covered} of {requirements.length} requirements · {sourceCount} unique portfolio sources</span></div>
      <div role="progressbar" aria-label="Requirements with at least one portfolio source" aria-valuemin={0} aria-valuemax={requirements.length} aria-valuenow={covered} className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--line)]"><span aria-hidden className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${covered / requirements.length * 100}%` }} /></div>
      <p className="mt-2 text-xs text-[var(--muted)]">Direct coverage count; this is not a confidence or probability measure.</p>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium">Inspect requirements and evidence</summary>
        <ul className="mt-3 space-y-3">
          {requirements.map((requirement) => { const evidence = Array.isArray(requirement.evidence) ? requirement.evidence : []; return <li key={`${requirement.category}-${requirement.requirement}`} className="rounded-md border hairline p-3">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="text-sm font-semibold">{requirement.requirement}</h4><p className="mt-1 text-xs text-[var(--muted)]">{requirement.category} · {titleCase(String(requirement.priority ?? "unknown"))} priority</p></div><span className="text-xs text-[var(--muted)]">{evidence.length ? `${evidence.length} sources` : "No direct evidence"}</span></div>
            {evidence.length ? <ul className="mt-3 space-y-3">{evidence.map((source) => <li key={source.url} className="border-l-2 border-[var(--accent)] pl-3">
              <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-[var(--accent)] hover:underline">{source.title}</a>
              {source.excerpt && <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{source.excerpt}</p>}
              {Array.isArray(source.matchedSignals) && source.matchedSignals.length > 0 && <p className="mt-1 text-xs text-[var(--muted)]">Matched: {source.matchedSignals.join(" · ")}</p>}
            </li>)}</ul> : <p className="mt-2 text-sm text-[var(--muted)]">No matching portfolio evidence was recorded for this requirement.</p>}
          </li>; })}
        </ul>
      </details>
    </section>}

    {(result.research?.note || citations.length > 0 || insights.length > 0) && <details className="rounded-lg border hairline p-3">
      <summary className="cursor-pointer text-sm font-semibold">External market research <span className="font-normal text-[var(--muted)]">· separate from evidence used for fit scoring</span></summary>
      {result.research.note && <p className="mt-3 text-sm leading-6 text-[var(--muted)]">{result.research.note}</p>}
      {insights.map((insight) => <article key={insight.heading} className="mt-3 rounded-md bg-[var(--surface-support)] p-3"><h4 className="text-sm font-semibold">{insight.heading}</h4><p className="mt-1 text-sm leading-5">{insight.analysis}</p><p className="mt-2 text-xs text-[var(--muted)]"><span className="font-semibold">Hiring implication:</span> {insight.implication}</p></article>)}
      {citations.length > 0 && <ul className="mt-3 space-y-2">{citations.map((citation) => <li key={citation.url} className="rounded-md border hairline p-3"><a href={citation.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-[var(--accent)] hover:underline">{citation.title}</a><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{citation.excerpt}</p></li>)}</ul>}
    </details>}
  </section>;
}

export function AdminInteractions() {
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [fileType, setFileType] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [scoreMin, setScoreMin] = useState("");
  const [scoreMax, setScoreMax] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [list, setList] = useState<ListResult | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Interaction | null>(null);
  const [selectedForDeletion, setSelectedForDeletion] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState(false);
  const listCache = useRef(new Map<string, CacheEntry<ListResult>>());
  const detailCache = useRef(new Map<string, CacheEntry<Detail>>());
  const selectedRef = useRef<Interaction | null>(null);
  const listRequestId = useRef(0);
  const detailRequestId = useRef(0);
  const scoreMinValue = scoreMin === "" ? undefined : Number(scoreMin);
  const scoreMaxValue = scoreMax === "" ? undefined : Number(scoreMax);
  const filters = useMemo<InteractionFilters>(() => ({
    type, status, fileType, from, to, search,
    scoreMin: type === "portfolio-chat" ? undefined : scoreMinValue,
    scoreMax: type === "portfolio-chat" ? undefined : scoreMaxValue,
  }), [type, status, fileType, from, to, search, scoreMinValue, scoreMaxValue]);
  const listKey = filterCacheKey(filters);
  const invalidScoreBounds = type !== "portfolio-chat" && (
    (scoreMinValue !== undefined && (!Number.isInteger(scoreMinValue) || scoreMinValue < 0 || scoreMinValue > 100)) ||
    (scoreMaxValue !== undefined && (!Number.isInteger(scoreMaxValue) || scoreMaxValue < 0 || scoreMaxValue > 100)) ||
    (scoreMinValue !== undefined && scoreMaxValue !== undefined && scoreMinValue > scoreMaxValue)
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const requestId = ++listRequestId.current;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      if (invalidScoreBounds) {
        setList(null); setCursor(null); setLoading(false); setError("Fit score bounds must be whole numbers from 0 to 100, with minimum no greater than maximum.");
        return;
      }
      const cached = listCache.current.get(listKey);
      if (cached && cacheIsFresh(cached)) {
        setList(cached.value); setCursor(cached.value.nextCursor); setLoading(false); setError(""); setNotice(""); setSelectedForDeletion(new Set());
        const previous = selectedRef.current;
        const match = previous && cached.value.items.find((item) => interactionKey(item) === interactionKey(previous));
        selectedRef.current = match ?? null; setSelected(match ?? null);
        if (!match) setDetail(null);
        return;
      }
      if (cached) listCache.current.delete(listKey);
      setLoading(true); setError(""); setNotice(""); setCursor(null); setSelectedForDeletion(new Set()); setList(null);
      void fetch(`/api/admin/interactions?${interactionParams(filters)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not load interactions."); return data as ListResult; })
      .then((data) => {
        if (requestId !== listRequestId.current) return;
        if (data.items.length <= 250) rememberCache(listCache.current, listKey, data);
        else listCache.current.delete(listKey); // shortcut: skip oversized filter caches to bound tab memory, raise the limit if real history volumes require it.
        setList(data); setCursor(data.nextCursor);
        const previous = selectedRef.current;
        const match = previous && data.items.find((item) => interactionKey(item) === interactionKey(previous));
        selectedRef.current = match ?? null; setSelected(match ?? null);
        if (!match) setDetail(null);
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted && requestId === listRequestId.current) setError(reason instanceof Error ? reason.message : "Could not load interactions."); })
      .finally(() => { if (!controller.signal.aborted && requestId === listRequestId.current) setLoading(false); });
    }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [filters, invalidScoreBounds, listKey]);

  async function loadMore() {
    if (!cursor || !list) return;
    const requestId = listRequestId.current;
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/admin/interactions?${interactionParams(filters, cursor)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load more interactions.");
      if (requestId !== listRequestId.current) return;
      const nextList = { ...data, items: [...list.items, ...data.items] } as ListResult;
      if (nextList.items.length <= 250) rememberCache(listCache.current, listKey, nextList);
      else listCache.current.delete(listKey); // shortcut: skip oversized filter caches to bound tab memory, raise the limit if real history volumes require it.
      setList(nextList);
      setCursor(data.nextCursor);
    } catch (reason) { if (requestId === listRequestId.current) setError(reason instanceof Error ? reason.message : "Could not load more interactions."); }
    finally { if (requestId === listRequestId.current) setLoading(false); }
  }

  async function openDetail(item: Interaction) {
    const requestId = ++detailRequestId.current;
    selectedRef.current = item; setSelected(item); setDetail(null); setDetailLoading(true); setDetailError(""); setError("");
    const key = interactionKey(item);
    const cached = detailCache.current.get(key);
    if (cached && cacheIsFresh(cached)) { setDetail(cached.value); setDetailLoading(false); return; }
    if (cached) detailCache.current.delete(key);
    try {
      const response = await fetch(`/api/admin/interactions/${item.type}/${item.id}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load this interaction.");
      if (requestId !== detailRequestId.current) return;
      setDetail(data as Detail); rememberCache(detailCache.current, key, data as Detail);
    } catch (reason) { if (requestId === detailRequestId.current) setDetailError(reason instanceof Error ? reason.message : "Could not load this interaction."); }
    finally { if (requestId === detailRequestId.current) setDetailLoading(false); }
  }

  async function deleteSelectedInteractions() {
    if (!list || deleting) return;
    const items = list.items.filter((item) => selectedForDeletion.has(interactionKey(item)));
    if (!items.length) return;
    const confirmed = window.confirm(`Permanently delete ${items.length} selected interaction${items.length === 1 ? "" : "s"}, including its saved conversation and follow-up history? This cannot be undone.`);
    if (!confirmed) return;

    setDeleting(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/interactions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: items.map(({ type, id }) => ({ type, id })) }),
      });
      const data = await response.json() as {
        deleted: Array<{ type: Interaction["type"]; id: string }>;
        failed: Array<{ type: Interaction["type"]; id: string; error: string }>;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error || "Could not delete selected interactions.");
      const deletedKeys = new Set(data.deleted.map(interactionKey));
      const deletedChats = data.deleted.filter((item) => item.type === "portfolio-chat").length;
      const deletedJobFits = data.deleted.length - deletedChats;
      const deletedScores = new Map<number, number>();
      for (const item of list.items) if (item.type === "job-fit" && item.fitScore !== null && deletedKeys.has(interactionKey(item))) deletedScores.set(item.fitScore, (deletedScores.get(item.fitScore) ?? 0) + 1);
      const expiringDeleted = items.filter((item) => deletedKeys.has(interactionKey(item)) && item.type === "job-fit" && new Date(item.expiresAt).getTime() <= Date.now() + 30 * 86_400_000).length;
      setList((current) => current ? {
        ...current,
        total: Math.max(0, current.total - data.deleted.length),
        chats: Math.max(0, current.chats - deletedChats),
        jobFits: Math.max(0, current.jobFits - deletedJobFits),
        expiring: Math.max(0, current.expiring - expiringDeleted),
        scoreDistribution: current.scoreDistribution.map((entry) => ({ ...entry, count: Math.max(0, entry.count - (deletedScores.get(entry.score) ?? 0)) })),
        items: current.items.filter((item) => !deletedKeys.has(interactionKey(item))),
      } : current);
      setSelectedForDeletion(new Set(data.failed.map(interactionKey)));
      if (selected && deletedKeys.has(interactionKey(selected))) { detailRequestId.current += 1; setSelected(null); setDetail(null); }
      if (data.deleted.length) { listCache.current.clear(); detailCache.current.clear(); }
      if (selected && deletedKeys.has(interactionKey(selected))) selectedRef.current = null;
      if (data.failed.length) setError(`${data.deleted.length} deleted. ${data.failed.length} could not be deleted: ${data.failed[0].error}`);
      else setNotice(`${data.deleted.length} interaction${data.deleted.length === 1 ? "" : "s"} deleted.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete selected interactions.");
    } finally {
      setDeleting(false);
    }
  }

  function resetFilters() { setType("all"); setStatus("all"); setFileType("all"); setFrom(""); setTo(""); setScoreMin(""); setScoreMax(""); setQuery(""); }
  const inquiry = detail?.inquiry as Record<string, unknown> | undefined;
  const result = inquiry?.coreResult as JobFitIntelligenceResult | null | undefined;

  return <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div><p className="eyebrow">Portfolio admin</p><h1 className="editorial-title mt-3 text-4xl">Visitor interactions</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--muted)]">Review portfolio chats and Job Fit submissions, results, and follow-up activity.</p></div>
      <p className="text-sm text-[var(--muted)]">Records are scheduled for deletion 18 months after submission.</p>
    </header>

    <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[{ title: "Interactions", value: list?.total }, { title: "Portfolio chats", value: list?.chats }, { title: "Job Fit", value: list?.jobFits }, { title: "Expiring in 30 days", value: list?.expiring }].map((metric) => <div key={metric.title} className="surface rounded-lg p-4"><p className="text-sm text-[var(--muted)]">{metric.title}</p><p className="mt-1 text-2xl font-semibold text-[var(--accent)]">{metric.value ?? "—"}</p></div>)}
    </div>

    <section className="surface rounded-lg p-4 sm:p-5" aria-label="Search and filter interactions">
      <div className="grid gap-3 lg:grid-cols-[minmax(220px,1.5fr)_repeat(4,minmax(130px,1fr))_auto]">
        <label className="relative"><span className="sr-only">Search session, role, company, page, or filename</span><Search aria-hidden className="absolute left-3 top-3 h-4 w-4 text-[var(--muted)]" /><input className={`${inputClass} pl-9`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search role, company, page, file…" /></label>
        <label><span className="sr-only">Interaction type</span><select className={inputClass} value={type} onChange={(event) => setType(event.target.value)}><option value="all">All interactions</option><option value="portfolio-chat">Portfolio chats</option><option value="job-fit">Job Fit</option></select></label>
        <label><span className="sr-only">Outcome</span><select className={inputClass} value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Any outcome</option><option value="COMPLETE">Completed</option><option value="INTERRUPTED">Interrupted</option><option value="QUEUED">Queued</option><option value="RESEARCHING">Researching</option><option value="CORE_COMPLETE">Core complete</option><option value="FAILED">Failed</option></select></label>
        <label><span className="sr-only">Uploaded file type</span><select className={inputClass} value={fileType} onChange={(event) => setFileType(event.target.value)}><option value="all">All file types</option><option value="application/pdf">PDF</option><option value="text/plain">TXT</option><option value="application/vnd.openxmlformats-officedocument.wordprocessingml.document">DOCX</option></select></label>
        <label><span className="sr-only">From date</span><input aria-label="From date" className={inputClass} type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label><span className="sr-only">To date</span><input aria-label="To date" className={inputClass} type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      </div>
      <div className="mt-4 grid gap-4 border-t hairline pt-4 md:grid-cols-[minmax(250px,0.8fr)_minmax(0,1.2fr)]">
        <fieldset disabled={type === "portfolio-chat"} className="min-w-0 disabled:opacity-50">
          <legend className="text-sm font-semibold">Fit score range</legend>
          <p className="mt-1 text-xs text-[var(--muted)]">Fit Checks only · inclusive · leave either bound blank for an open range.</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="text-xs text-[var(--muted)]">Minimum
              <input aria-label="Minimum Fit Check score" className={`${inputClass} mt-1`} type="number" min="0" max="100" step="1" inputMode="numeric" value={scoreMin} onChange={(event) => setScoreMin(event.target.value)} placeholder="0" />
            </label>
            <label className="text-xs text-[var(--muted)]">Maximum
              <input aria-label="Maximum Fit Check score" className={`${inputClass} mt-1`} type="number" min="0" max="100" step="1" inputMode="numeric" value={scoreMax} onChange={(event) => setScoreMax(event.target.value)} placeholder="100" />
            </label>
          </div>
        </fieldset>
        {type !== "portfolio-chat" && <ScoreDistribution scores={list?.scoreDistribution ?? []} min={scoreMinValue} max={scoreMaxValue} />}
        {type === "portfolio-chat" && <p className="self-center text-xs text-[var(--muted)]">Choose “All interactions” or “Job Fit” to filter by score.</p>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-[var(--muted)]"><SlidersHorizontal aria-hidden className="mr-1 inline h-3.5 w-3.5" />Newest first · 50 records per page · search uses metadata only</p><button type="button" onClick={resetFilters} className="rounded px-2 py-1 text-sm font-medium text-[var(--accent)] hover:underline">Reset filters</button></div>
    </section>

    {error && <p role="alert" className="mt-4 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    {notice && <p role="status" className="mt-4 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">{notice}</p>}
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(300px,0.9fr)_minmax(0,1.35fr)]">
      <section className="surface overflow-hidden rounded-lg" aria-label="Interaction results">
        <div className="flex items-center justify-between gap-3 border-b hairline px-4 py-4"><h2 className="font-semibold">{loading && !list ? "Loading interactions…" : `${list?.total ?? 0} interactions`}</h2><span className="text-xs text-[var(--muted)]">{list?.expiring ? `${list.expiring} expiring soon` : "18-month retention"}</span></div>
        {list?.items.length ? <div className="flex flex-wrap items-center justify-between gap-3 border-b hairline px-4 py-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Select all loaded interactions" checked={list.items.length > 0 && list.items.every((item) => selectedForDeletion.has(interactionKey(item)))} onChange={(event) => setSelectedForDeletion((current) => { const next = new Set(current); for (const item of list.items) { if (event.target.checked) next.add(interactionKey(item)); else next.delete(interactionKey(item)); } return next; })} />Select all loaded</label><button type="button" onClick={() => void deleteSelectedInteractions()} disabled={!selectedForDeletion.size || deleting} className="inline-flex h-9 items-center gap-2 rounded-md border hairline px-3 text-sm font-medium hover:border-red-500 disabled:cursor-not-allowed disabled:opacity-50"><Trash2 aria-hidden className="h-4 w-4" />{deleting ? "Deleting…" : `Delete selected (${selectedForDeletion.size})`}</button></div> : null}
        {loading && !list ? <p className="p-6 text-sm text-[var(--muted)]">Loading records…</p> : list?.items.length ? <ul className="divide-y divide-[var(--line)]">{list.items.map((item) => <li key={`${item.type}-${item.id}`} className="flex items-start gap-2 p-3"><input type="checkbox" aria-label={`Select ${item.title} (${item.type})`} checked={selectedForDeletion.has(interactionKey(item))} onChange={(event) => setSelectedForDeletion((current) => { const next = new Set(current); if (event.target.checked) next.add(interactionKey(item)); else next.delete(interactionKey(item)); return next; })} className="mt-5 shrink-0" /><button type="button" onClick={() => void openDetail(item)} aria-current={selected?.id === item.id ? "true" : undefined} className={`min-w-0 flex-1 p-1 text-left transition hover:bg-[var(--surface-support)] ${selected?.id === item.id ? "border-l-[3px] border-[var(--accent)] bg-[var(--surface-support)]" : "border-l-[3px] border-transparent"}`}>
          <div className="flex items-start gap-3">{item.type === "job-fit" ? <FileText aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" /> : <MessageCircle aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />}<div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{item.title}</span><span className="rounded-full bg-[var(--surface-support)] px-2 py-0.5 text-[11px]">{item.type === "job-fit" ? "Job Fit" : "Chat"}</span><span className="text-xs text-[var(--muted)]">{titleCase(item.status)}</span></div><p className="mt-1 truncate text-sm text-[var(--muted)]">{item.company || item.pagePath || item.session}{item.fileName ? ` · ${item.fileName}` : ""}</p>{item.type === "job-fit" && <div className="mt-2 flex items-center gap-2">{item.fitScore === null ? <span className="text-xs text-[var(--muted)]">No saved fit score</span> : <><div role="progressbar" aria-label="Overall Fit Check score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.fitScore} className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--line)]"><span aria-hidden className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${item.fitScore}%` }} /></div><span className="shrink-0 text-xs font-semibold">{item.fitScore}/100</span></>}</div>}<div className="mt-2 flex flex-wrap gap-x-3 text-xs text-[var(--muted)]"><span>{dateLabel(item.createdAt)}</span><span>{item.count} {item.type === "job-fit" ? "follow-up messages" : "messages"}</span>{item.contentType && <span>{item.contentType === "application/pdf" ? "PDF" : item.contentType === "text/plain" ? "TXT" : item.contentType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ? "DOCX" : "Other file"}</span>}{item.fileSizeBand && <span>{item.fileSizeBand}</span>}</div></div></div>
        </button></li>)}</ul> : <div className="p-8 text-center"><p className="font-medium">No interactions found</p><p className="mt-1 text-sm text-[var(--muted)]">Try a different search or reset the filters.</p></div>}
        {cursor && <div className="border-t hairline p-4"><button disabled={loading} onClick={() => void loadMore()} className="h-10 w-full rounded-md border hairline text-sm font-medium hover:border-[var(--accent)] disabled:opacity-50">{loading ? "Loading…" : "Load 50 more"}</button></div>}
      </section>

      <section className="surface min-h-[360px] rounded-lg p-5" aria-label="Interaction detail" aria-live="polite">
        {!selected ? <div className="flex min-h-[320px] flex-col items-center justify-center text-center"><MessageCircle aria-hidden className="h-8 w-8 text-[var(--accent)]" /><h2 className="mt-3 font-semibold">Select an interaction</h2><p className="mt-1 max-w-sm text-sm text-[var(--muted)]">Review its conversation, job description, assessment, and processing history.</p></div> : detailLoading ? <p className="py-10 text-center text-sm text-[var(--muted)]">Loading interaction detail…</p> : detail ? <>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b hairline pb-4"><div><p className="eyebrow">{detail.type === "job-fit" ? "Job Fit review" : "Portfolio chat"}</p><h2 className="mt-2 text-2xl font-semibold">{(inquiry?.role as string) || selected.title}</h2><p className="mt-1 text-sm text-[var(--muted)]">{(inquiry?.company as string) || (typeof detail.pagePath === "string" ? detail.pagePath : null) || selected.session} · {dateLabel(String(detail.createdAt))}</p></div>{detail.type === "job-fit" && selected.sourceAvailable && <a href={`/api/admin/interactions/job-fit/${selected.id}/source`} className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--accent)] px-3 text-sm font-medium text-white"><Download aria-hidden className="h-4 w-4" />Original JD</a>}</div>
          {detail.type === "portfolio-chat" ? <div className="mt-5 space-y-4">{detail.turns?.map((turn, index) => <article key={`${turn.role}-${turn.createdAt}-${index}`} className={`rounded-lg p-4 ${turn.role === "assistant" ? "bg-[var(--surface-support)]" : "border hairline"}`}><div className="flex justify-between gap-3"><h3 className="text-sm font-semibold">{turn.role === "assistant" ? "Portfolio assistant" : "Visitor"}</h3><time className="text-xs text-[var(--muted)]">{dateLabel(turn.createdAt)}</time></div>{turn.role === "assistant" ? <MarkdownText text={turn.content} className="mt-2 text-sm" /> : <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{turn.content}</p>}{turn.provider && <p className="mt-2 text-xs text-[var(--muted)]">Mode: {turn.provider}</p>}{Array.isArray(turn.citations) && turn.citations.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{turn.citations.map((citation: unknown, citationIndex: number) => { const item = citation as { title?: string; url?: string }; return item.url ? <a key={`${item.url}-${citationIndex}`} href={item.url} target={item.url.startsWith("http") ? "_blank" : undefined} rel={item.url.startsWith("http") ? "noopener noreferrer" : undefined} className="rounded-full border hairline px-2.5 py-1 text-xs text-[var(--accent)] hover:underline">{item.title || item.url}</a> : null; })}</div>}</article>)}</div> : inquiry ? <div className="mt-5 space-y-5">
            <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg bg-[var(--surface-support)] p-4"><p className="text-xs text-[var(--muted)]">Outcome</p><p className="mt-1 font-semibold">{titleCase(String(inquiry.status))}</p></div><div className="rounded-lg bg-[var(--surface-support)] p-4"><p className="text-xs text-[var(--muted)]">Retention expires</p><p className="mt-1 font-semibold">{dateLabel(String(inquiry.expiresAt))}</p></div></div>
            {result && <FitCheckAudit result={result} />}
            {(typeof inquiry.jdText === "string" && inquiry.jdText.length > 0 || inquiry.jdTextUnavailable === true) && <details className="rounded-lg border hairline p-3"><summary className="cursor-pointer text-sm font-semibold">Extracted job description</summary>{inquiry.jdTextUnavailable === true && <p role="status" className="mt-3 rounded-md border hairline p-3 text-sm text-[var(--muted)]">This JD was encrypted with an older key, so its text cannot be opened. The saved assessment is still available.</p>}{typeof inquiry.jdText === "string" && <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border hairline bg-[var(--panel)] p-4 text-sm leading-6">{inquiry.jdText}</pre>}</details>}
            {Array.isArray(inquiry.events) && <details className="rounded-lg border hairline p-3"><summary className="cursor-pointer text-sm font-semibold">Processing history ({inquiry.events.length})</summary><ol className="mt-3 space-y-2">{(inquiry.events as Array<Record<string, unknown>>).map((event, index) => <li key={`${event.stage}-${index}`} className="rounded-md border hairline p-3"><div className="flex justify-between gap-3 text-sm"><strong>{titleCase(String(event.stage))}</strong><time className="text-xs text-[var(--muted)]">{dateLabel(String(event.createdAt))}</time></div><p className="mt-1 text-sm text-[var(--muted)]">{String(event.detail)}</p></li>)}</ol></details>}
            {Array.isArray(inquiry.chats) && inquiry.chats.length > 0 && <details className="rounded-lg border hairline p-3"><summary className="cursor-pointer text-sm font-semibold">Follow-up conversation ({inquiry.chats.length})</summary><div className="mt-3 space-y-2">{(inquiry.chats as Array<Record<string, unknown>>).map((message, index) => <article key={`${message.createdAt}-${index}`} className="rounded-md border hairline p-3"><p className="text-xs font-semibold text-[var(--accent)]">{titleCase(String(message.role))}</p>{String(message.role).toLowerCase() === "assistant" ? <MarkdownText text={String(message.content)} className="mt-1 text-sm" /> : <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{String(message.content)}</p>}</article>)}</div></details>}
          </div> : <p className="mt-8 text-sm text-[var(--muted)]">This record has expired or is unavailable.</p>}
          <p className="mt-6 border-t hairline pt-4 text-xs text-[var(--muted)]">This interaction is scheduled for automatic deletion 18 months after creation.</p>
        </> : detailError ? <p role="alert" className="py-10 text-center text-sm text-[var(--muted)]">{detailError}</p> : <p className="py-10 text-center text-sm text-[var(--muted)]">Choose a result to inspect its detail.</p>}
      </section>
    </div>
  </div>;
}
