"use client";

import { useEffect, useState } from "react";
import { Download, FileText, MessageCircle, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { MarkdownText } from "@/components/markdown-text";
import type { JobFitIntelligenceResult } from "@/lib/job-fit-intelligence";

type Interaction = { id: string; type: "job-fit" | "portfolio-chat"; title: string; company: string | null; pagePath: string | null; session: string; status: string; fileName: string | null; contentType: string | null; fileSizeBand: string | null; sourceAvailable: boolean; count: number; createdAt: string; expiresAt: string };
type ListResult = { items: Interaction[]; nextCursor: string | null; total: number; chats: number; jobFits: number; expiring: number };
type Detail = { id: string; type: string; turns?: Array<{ role: string; content: string; citations: unknown; provider: string | null; status: string; createdAt: string }>; inquiry?: Record<string, unknown>; [key: string]: unknown };

const inputClass = "h-11 w-full rounded-md border hairline bg-[var(--panel-strong)] px-3 text-sm text-[var(--foreground)]";
const dateLabel = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const titleCase = (value: string) => value.toLowerCase().replace(/(^|_)([a-z])/g, (_match, _sep, letter: string) => ` ${letter.toUpperCase()}`).trim();
const interactionKey = (item: Pick<Interaction, "type" | "id">) => `${item.type}:${item.id}`;

export function AdminInteractions() {
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [fileType, setFileType] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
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

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ type, status });
    if (search) params.set("q", search);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (fileType !== "all") params.set("fileType", fileType);
    const timer = window.setTimeout(() => {
      setLoading(true); setError(""); setNotice(""); setCursor(null); setSelected(null); setSelectedForDeletion(new Set()); setDetail(null); setList(null);
      void fetch(`/api/admin/interactions?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not load interactions."); return data as ListResult; })
      .then((data) => { setList(data); setCursor(data.nextCursor); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load interactions."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [type, status, fileType, from, to, search]);

  async function loadMore() {
    if (!cursor || !list) return;
    setLoading(true); setError("");
    const params = new URLSearchParams({ type, status, cursor });
    if (search) params.set("q", search);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (fileType !== "all") params.set("fileType", fileType);
    try {
      const response = await fetch(`/api/admin/interactions?${params}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load more interactions.");
      setList((previous) => previous ? { ...data, items: [...previous.items, ...data.items] } : data);
      setCursor(data.nextCursor);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load more interactions."); }
    finally { setLoading(false); }
  }

  async function openDetail(item: Interaction) {
    setSelected(item); setDetail(null); setDetailLoading(true); setDetailError(""); setError("");
    try {
      const response = await fetch(`/api/admin/interactions/${item.type}/${item.id}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load this interaction.");
      setDetail(data as Detail);
    } catch (reason) { setDetailError(reason instanceof Error ? reason.message : "Could not load this interaction."); }
    finally { setDetailLoading(false); }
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
      const expiringDeleted = items.filter((item) => deletedKeys.has(interactionKey(item)) && item.type === "job-fit" && new Date(item.expiresAt).getTime() <= Date.now() + 30 * 86_400_000).length;
      setList((current) => current ? {
        ...current,
        total: Math.max(0, current.total - data.deleted.length),
        chats: Math.max(0, current.chats - deletedChats),
        jobFits: Math.max(0, current.jobFits - deletedJobFits),
        expiring: Math.max(0, current.expiring - expiringDeleted),
        items: current.items.filter((item) => !deletedKeys.has(interactionKey(item))),
      } : current);
      setSelectedForDeletion(new Set(data.failed.map(interactionKey)));
      if (selected && deletedKeys.has(interactionKey(selected))) { setSelected(null); setDetail(null); }
      if (data.failed.length) setError(`${data.deleted.length} deleted. ${data.failed.length} could not be deleted: ${data.failed[0].error}`);
      else setNotice(`${data.deleted.length} interaction${data.deleted.length === 1 ? "" : "s"} deleted.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete selected interactions.");
    } finally {
      setDeleting(false);
    }
  }

  function resetFilters() { setType("all"); setStatus("all"); setFileType("all"); setFrom(""); setTo(""); setQuery(""); }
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
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-[var(--muted)]"><SlidersHorizontal aria-hidden className="mr-1 inline h-3.5 w-3.5" />Newest first · 50 records per page · search uses metadata only</p><button type="button" onClick={resetFilters} className="rounded px-2 py-1 text-sm font-medium text-[var(--accent)] hover:underline">Reset filters</button></div>
    </section>

    {error && <p role="alert" className="mt-4 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    {notice && <p role="status" className="mt-4 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">{notice}</p>}
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(300px,0.9fr)_minmax(0,1.35fr)]">
      <section className="surface overflow-hidden rounded-lg" aria-label="Interaction results">
        <div className="flex items-center justify-between gap-3 border-b hairline px-4 py-4"><h2 className="font-semibold">{loading && !list ? "Loading interactions…" : `${list?.total ?? 0} interactions`}</h2><span className="text-xs text-[var(--muted)]">{list?.expiring ? `${list.expiring} expiring soon` : "18-month retention"}</span></div>
        {list?.items.length ? <div className="flex flex-wrap items-center justify-between gap-3 border-b hairline px-4 py-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Select all loaded interactions" checked={list.items.length > 0 && list.items.every((item) => selectedForDeletion.has(interactionKey(item)))} onChange={(event) => setSelectedForDeletion((current) => { const next = new Set(current); for (const item of list.items) { if (event.target.checked) next.add(interactionKey(item)); else next.delete(interactionKey(item)); } return next; })} />Select all loaded</label><button type="button" onClick={() => void deleteSelectedInteractions()} disabled={!selectedForDeletion.size || deleting} className="inline-flex h-9 items-center gap-2 rounded-md border hairline px-3 text-sm font-medium hover:border-red-500 disabled:cursor-not-allowed disabled:opacity-50"><Trash2 aria-hidden className="h-4 w-4" />{deleting ? "Deleting…" : `Delete selected (${selectedForDeletion.size})`}</button></div> : null}
        {loading && !list ? <p className="p-6 text-sm text-[var(--muted)]">Loading records…</p> : list?.items.length ? <ul className="divide-y divide-[var(--line)]">{list.items.map((item) => <li key={`${item.type}-${item.id}`} className="flex items-start gap-2 p-3"><input type="checkbox" aria-label={`Select ${item.title} (${item.type})`} checked={selectedForDeletion.has(interactionKey(item))} onChange={(event) => setSelectedForDeletion((current) => { const next = new Set(current); if (event.target.checked) next.add(interactionKey(item)); else next.delete(interactionKey(item)); return next; })} className="mt-5 shrink-0" /><button type="button" onClick={() => void openDetail(item)} aria-current={selected?.id === item.id ? "true" : undefined} className={`min-w-0 flex-1 p-1 text-left transition hover:bg-[var(--surface-support)] ${selected?.id === item.id ? "border-l-[3px] border-[var(--accent)] bg-[var(--surface-support)]" : "border-l-[3px] border-transparent"}`}>
          <div className="flex items-start gap-3">{item.type === "job-fit" ? <FileText aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" /> : <MessageCircle aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />}<div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{item.title}</span><span className="rounded-full bg-[var(--surface-support)] px-2 py-0.5 text-[11px]">{item.type === "job-fit" ? "Job Fit" : "Chat"}</span><span className="text-xs text-[var(--muted)]">{titleCase(item.status)}</span></div><p className="mt-1 truncate text-sm text-[var(--muted)]">{item.company || item.pagePath || item.session}{item.fileName ? ` · ${item.fileName}` : ""}</p><div className="mt-2 flex flex-wrap gap-x-3 text-xs text-[var(--muted)]"><span>{dateLabel(item.createdAt)}</span><span>{item.count} {item.type === "job-fit" ? "follow-up messages" : "messages"}</span>{item.contentType && <span>{item.contentType === "application/pdf" ? "PDF" : item.contentType === "text/plain" ? "TXT" : item.contentType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ? "DOCX" : "Other file"}</span>}{item.fileSizeBand && <span>{item.fileSizeBand}</span>}</div></div></div>
        </button></li>)}</ul> : <div className="p-8 text-center"><p className="font-medium">No interactions found</p><p className="mt-1 text-sm text-[var(--muted)]">Try a different search or reset the filters.</p></div>}
        {cursor && <div className="border-t hairline p-4"><button disabled={loading} onClick={() => void loadMore()} className="h-10 w-full rounded-md border hairline text-sm font-medium hover:border-[var(--accent)] disabled:opacity-50">{loading ? "Loading…" : "Load 50 more"}</button></div>}
      </section>

      <section className="surface min-h-[360px] rounded-lg p-5" aria-label="Interaction detail" aria-live="polite">
        {!selected ? <div className="flex min-h-[320px] flex-col items-center justify-center text-center"><MessageCircle aria-hidden className="h-8 w-8 text-[var(--accent)]" /><h2 className="mt-3 font-semibold">Select an interaction</h2><p className="mt-1 max-w-sm text-sm text-[var(--muted)]">Review its conversation, job description, assessment, and processing history.</p></div> : detailLoading ? <p className="py-10 text-center text-sm text-[var(--muted)]">Loading interaction detail…</p> : detail ? <>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b hairline pb-4"><div><p className="eyebrow">{detail.type === "job-fit" ? "Job Fit review" : "Portfolio chat"}</p><h2 className="mt-2 text-2xl font-semibold">{(inquiry?.role as string) || selected.title}</h2><p className="mt-1 text-sm text-[var(--muted)]">{(inquiry?.company as string) || (typeof detail.pagePath === "string" ? detail.pagePath : null) || selected.session} · {dateLabel(String(detail.createdAt))}</p></div>{detail.type === "job-fit" && selected.sourceAvailable && <a href={`/api/admin/interactions/job-fit/${selected.id}/source`} className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--accent)] px-3 text-sm font-medium text-white"><Download aria-hidden className="h-4 w-4" />Original JD</a>}</div>
          {detail.type === "portfolio-chat" ? <div className="mt-5 space-y-4">{detail.turns?.map((turn, index) => <article key={`${turn.role}-${turn.createdAt}-${index}`} className={`rounded-lg p-4 ${turn.role === "assistant" ? "bg-[var(--surface-support)]" : "border hairline"}`}><div className="flex justify-between gap-3"><h3 className="text-sm font-semibold">{turn.role === "assistant" ? "Portfolio assistant" : "Visitor"}</h3><time className="text-xs text-[var(--muted)]">{dateLabel(turn.createdAt)}</time></div>{turn.role === "assistant" ? <MarkdownText text={turn.content} className="mt-2 text-sm" /> : <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{turn.content}</p>}{turn.provider && <p className="mt-2 text-xs text-[var(--muted)]">Mode: {turn.provider}</p>}{Array.isArray(turn.citations) && turn.citations.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{turn.citations.map((citation: unknown, citationIndex: number) => { const item = citation as { title?: string; url?: string }; return item.url ? <a key={`${item.url}-${citationIndex}`} href={item.url} target={item.url.startsWith("http") ? "_blank" : undefined} rel={item.url.startsWith("http") ? "noopener noreferrer" : undefined} className="rounded-full border hairline px-2.5 py-1 text-xs text-[var(--accent)] hover:underline">{item.title || item.url}</a> : null; })}</div>}</article>)}</div> : inquiry ? <div className="mt-5 space-y-5">
            <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg bg-[var(--surface-support)] p-4"><p className="text-xs text-[var(--muted)]">Outcome</p><p className="mt-1 font-semibold">{titleCase(String(inquiry.status))}</p></div><div className="rounded-lg bg-[var(--surface-support)] p-4"><p className="text-xs text-[var(--muted)]">Retention expires</p><p className="mt-1 font-semibold">{dateLabel(String(inquiry.expiresAt))}</p></div></div>
            {(typeof inquiry.jdText === "string" && inquiry.jdText.length > 0 || inquiry.jdTextUnavailable === true) && <section><h3 className="font-semibold">Extracted job description</h3>{inquiry.jdTextUnavailable === true && <p role="status" className="mt-2 rounded-md border hairline p-3 text-sm text-[var(--muted)]">This JD was encrypted with an older key, so its text cannot be opened. The saved assessment is still available.</p>}{typeof inquiry.jdText === "string" && <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border hairline bg-[var(--panel)] p-4 text-sm leading-6">{inquiry.jdText}</pre>}</section>}
            {result && <section><h3 className="font-semibold">Assessment</h3><p className="mt-2 text-sm leading-6">{result.summary}</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><div className="rounded-lg bg-[var(--surface-support)] p-4"><p className="text-xs text-[var(--muted)]">Fit score</p><p className="mt-1 text-2xl font-semibold">{result.scoring.fitScore}<span className="text-sm text-[var(--muted)]">/100</span></p></div><div className="rounded-lg bg-[var(--surface-support)] p-4"><p className="text-xs text-[var(--muted)]">Evidence confidence</p><p className="mt-1 text-2xl font-semibold">{result.scoring.evidenceConfidence}%</p></div></div><p className="mt-3 text-sm text-[var(--muted)]">Research: {result.research.note}</p>{result.research.citations.length > 0 && <ul className="mt-3 space-y-2">{result.research.citations.map((citation) => <li key={citation.url} className="rounded-md border hairline p-3"><a href={citation.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-[var(--accent)] hover:underline">{citation.title}</a><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{citation.excerpt}</p></li>)}</ul>}{result.requirementEvidence.length > 0 && <details className="mt-4"><summary className="cursor-pointer text-sm font-medium">Requirements and evidence ({result.requirementEvidence.length})</summary><ul className="mt-3 space-y-3">{result.requirementEvidence.map((requirement) => <li key={requirement.requirement} className="rounded-md border hairline p-3"><p className="text-sm font-medium">{requirement.requirement}</p>{requirement.evidence.length ? <ul className="mt-2 space-y-1">{requirement.evidence.map((evidence) => <li key={evidence.url}><a href={evidence.url} target="_blank" rel="noopener noreferrer" className="text-xs text-[var(--accent)] hover:underline">{evidence.title}</a></li>)}</ul> : <p className="mt-1 text-xs text-[var(--muted)]">No matching portfolio evidence was found.</p>}</li>)}</ul></details>}</section>}
            {Array.isArray(inquiry.events) && <section><h3 className="font-semibold">Processing activity</h3><ol className="mt-2 space-y-2">{(inquiry.events as Array<Record<string, unknown>>).map((event, index) => <li key={`${event.stage}-${index}`} className="rounded-md border hairline p-3"><div className="flex justify-between gap-3 text-sm"><strong>{titleCase(String(event.stage))}</strong><time className="text-xs text-[var(--muted)]">{dateLabel(String(event.createdAt))}</time></div><p className="mt-1 text-sm text-[var(--muted)]">{String(event.detail)}</p></li>)}</ol></section>}
            {Array.isArray(inquiry.chats) && inquiry.chats.length > 0 && <section><h3 className="font-semibold">Follow-up conversation</h3><div className="mt-2 space-y-2">{(inquiry.chats as Array<Record<string, unknown>>).map((message, index) => <article key={`${message.createdAt}-${index}`} className="rounded-md border hairline p-3"><p className="text-xs font-semibold text-[var(--accent)]">{titleCase(String(message.role))}</p>{String(message.role).toLowerCase() === "assistant" ? <MarkdownText text={String(message.content)} className="mt-1 text-sm" /> : <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{String(message.content)}</p>}</article>)}</div></section>}
          </div> : <p className="mt-8 text-sm text-[var(--muted)]">This record has expired or is unavailable.</p>}
          <p className="mt-6 border-t hairline pt-4 text-xs text-[var(--muted)]">This interaction is scheduled for automatic deletion 18 months after creation.</p>
        </> : detailError ? <p role="alert" className="py-10 text-center text-sm text-[var(--muted)]">{detailError}</p> : <p className="py-10 text-center text-sm text-[var(--muted)]">Choose a result to inspect its detail.</p>}
      </section>
    </div>
  </div>;
}
