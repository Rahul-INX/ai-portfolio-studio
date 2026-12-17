"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ExternalLink, GripVertical, Plus } from "lucide-react";
import { MarkdownEditor } from "@/components/markdown-editor";
import { MarkdownText } from "@/components/markdown-text";
import { readApiResponse } from "@/lib/api-response";
import { futureTimelineYear } from "@/lib/timeline-period";
import type { TimelineItem } from "@/lib/types";

type DraftEntry = TimelineItem & { clientKey: string };

function toDrafts(items: TimelineItem[]): DraftEntry[] {
  return items.map((item, index) => ({ ...item, clientKey: item.id ?? `fallback-${index}` }));
}

function sameFields(left: TimelineItem, right: TimelineItem) {
  return left.title === right.title && left.period === right.period && left.description === right.description && left.signal === right.signal;
}

export function AdminJourneyEditor({ initialItems, initialSelectedId, initialCreate = false }: { initialItems: TimelineItem[]; initialSelectedId?: string; initialCreate?: boolean }) {
  const router = useRouter();
  const [entries, setEntries] = useState(() => {
    const current = toDrafts(initialItems);
    return initialCreate ? [{ clientKey: "new-initial", title: "", period: "", description: "", signal: "", sortOrder: 0 }, ...current] : current;
  });
  const [savedEntries, setSavedEntries] = useState(() => toDrafts(initialItems));
  const [selectedKey, setSelectedKey] = useState(() => initialCreate ? "new-initial" : initialItems.find((item) => item.id === initialSelectedId)?.id ?? initialItems[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(initialCreate ? "Unsaved changes." : "");
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const readOnly = initialItems.some((item) => !item.id);
  const selected = entries.find((item) => item.clientKey === selectedKey);
  const savedSelected = savedEntries.find((item) => item.clientKey === selectedKey);
  const orderChanged = entries.length !== savedEntries.length || entries.some((item, index) => item.clientKey !== savedEntries[index]?.clientKey);
  const fieldsChanged = Boolean(selected && (!savedSelected || !sameFields(selected, savedSelected)));
  const hasUnsavedChanges = orderChanged || fieldsChanged;
  const position = selected ? entries.findIndex((item) => item.clientKey === selected.clientKey) + 1 : 0;
  const futureYear = selected ? futureTimelineYear(selected.period) : null;

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [hasUnsavedChanges]);

  function restoreSaved() {
    setEntries(savedEntries);
    setSelectedKey(savedEntries[0]?.clientKey ?? "");
    setMessage("");
  }

  function selectEntry(key: string) {
    if (key === selectedKey) return;
    if (hasUnsavedChanges && !window.confirm("Discard your unsaved Journey changes?")) return;
    if (hasUnsavedChanges) restoreSaved();
    setSelectedKey(key);
    setMessage("");
  }

  function addEntry() {
    if (readOnly) return;
    if (hasUnsavedChanges && !window.confirm("Discard your unsaved Journey changes?")) return;
    const base = hasUnsavedChanges ? savedEntries : entries;
    const entry: DraftEntry = {
      clientKey: `new-${Date.now()}`,
      title: "",
      period: "",
      description: "",
      signal: "",
      sortOrder: 0,
    };
    setEntries([entry, ...base]);
    setSelectedKey(entry.clientKey);
    setMessage("Unsaved changes.");
  }

  function moveEntry(key: string, offset: number) {
    setEntries((current) => {
      const from = current.findIndex((item) => item.clientKey === key);
      const to = from + offset;
      if (from < 0 || to < 0 || to >= current.length) return current;
      const next = [...current];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
    setMessage("Unsaved changes.");
  }

  function updateSelected(field: "title" | "period" | "description" | "signal", value: string) {
    if (!selected) return;
    setEntries((current) => current.map((item) => item.clientKey === selected.clientKey ? { ...item, [field]: value } : item));
    setMessage("Unsaved changes.");
  }

  async function save() {
    if (!selected || readOnly) return;
    setSaving(true);
    setMessage("Saving changes…");
    let nextEntries = entries;
    let nextSavedEntries = savedEntries;

    try {
      if (fieldsChanged) {
        const response = await fetch("/api/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "timeline",
            id: selected.id,
            title: selected.title,
            period: selected.period,
            description: selected.description,
            signal: selected.signal,
            sortOrder: savedSelected?.sortOrder ?? 0,
          }),
        });
        const result = await readApiResponse<{ item: TimelineItem }>(response);
        const saved = { ...result.item, clientKey: result.item.id ?? selected.clientKey };
        nextEntries = entries.map((item) => item.clientKey === selected.clientKey ? saved : item);
        nextSavedEntries = savedSelected
          ? savedEntries.map((item) => item.clientKey === selected.clientKey ? saved : item)
          : [...savedEntries, saved];
        setEntries(nextEntries);
        setSavedEntries(nextSavedEntries);
        setSelectedKey(saved.clientKey);
      }

      const nextOrderChanged = nextEntries.length !== nextSavedEntries.length || nextEntries.some((item, index) => item.clientKey !== nextSavedEntries[index]?.clientKey);
      if (nextOrderChanged) {
        if (nextEntries.some((item) => !item.id)) throw new Error("Save each new entry before changing its position.");
        const response = await fetch("/api/admin/timeline/reorder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: nextEntries.map((item) => item.id) }),
        });
        const result = await readApiResponse<{ items: Array<{ id: string; sortOrder: number }> }>(response);
        const ranks = new Map(result.items.map((item) => [item.id, item.sortOrder]));
        nextEntries = nextEntries.map((item) => ({ ...item, sortOrder: ranks.get(item.id!) ?? item.sortOrder }));
        setEntries(nextEntries);
        setSavedEntries(nextEntries);
      }

      setMessage("Saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save Journey changes. Your edits are still here.");
    } finally {
      setSaving(false);
    }
  }

  function dropEntry(targetKey: string) {
    if (!draggedKey || draggedKey === targetKey) return;
    setEntries((current) => {
      const from = current.findIndex((item) => item.clientKey === draggedKey);
      const to = current.findIndex((item) => item.clientKey === targetKey);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setDraggedKey(null);
    setMessage("Unsaved changes.");
  }

  return (
    <div className="mt-8 pb-28">
      <div className="grid gap-6 lg:grid-cols-[minmax(18rem,0.78fr)_minmax(0,1.5fr)]">
        <section aria-labelledby="journey-entries-heading" className="surface min-w-0 rounded-lg p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="journey-entries-heading" className="text-xl font-semibold">Journey entries <span className="text-sm font-normal text-[var(--muted)]">({entries.length})</span></h2>
              <p className="mt-1 text-sm text-[var(--muted)]">Drag or use the arrows to change the order visitors see.</p>
            </div>
            <button type="button" onClick={addEntry} disabled={readOnly || saving} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md bg-ink-900 px-3 text-sm font-medium text-white transition hover:bg-cobalt-600 disabled:opacity-50 dark:bg-ink-50 dark:text-ink-950">
              <Plus aria-hidden className="h-4 w-4" /> Add entry
            </button>
          </div>

          {readOnly ? <p role="status" className="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">Journey data is read-only while the database is unavailable.</p> : null}
          <ol aria-label="Journey entries" className="mt-5 space-y-2">
            {entries.map((item, index) => {
              const year = futureTimelineYear(item.period);
              return (
                <li key={item.clientKey} data-entry-id={item.id ?? item.clientKey} draggable={!readOnly && !saving} onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; setDraggedKey(item.clientKey); }} onDragOver={(event) => event.preventDefault()} onDrop={() => dropEntry(item.clientKey)} onDragEnd={() => setDraggedKey(null)} className={`group flex items-center gap-2 rounded-lg border p-2 transition ${item.clientKey === selectedKey ? "border-sage-500/80 bg-sage-500/10" : "border-[var(--line)] hover:border-[var(--line-strong)]"}`}>
                  <span aria-hidden className="cursor-grab px-1 text-[var(--muted)] active:cursor-grabbing"><GripVertical className="h-4 w-4" /></span>
                  <button type="button" aria-pressed={item.clientKey === selectedKey} onClick={() => selectEntry(item.clientKey)} className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-1 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]">
                    <span className="shrink-0 rounded-md bg-[var(--panel-strong)] px-2 py-1 font-mono text-xs text-[var(--muted)]">{item.period || "No period"}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title || "New timeline entry"}</span>
                    {year ? <span className="rounded-full border border-cobalt-500/40 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-cobalt-600 dark:text-cobalt-300">Planned</span> : null}
                  </button>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" aria-label={`Move ${item.title || "new entry"} earlier`} onClick={() => moveEntry(item.clientKey, -1)} disabled={readOnly || saving || index === 0} className="grid h-8 w-8 place-items-center rounded border hairline text-[var(--muted)] transition hover:text-[var(--foreground)] disabled:opacity-35"><ArrowUp aria-hidden className="h-4 w-4" /></button>
                    <button type="button" aria-label={`Move ${item.title || "new entry"} later`} onClick={() => moveEntry(item.clientKey, 1)} disabled={readOnly || saving || index === entries.length - 1} className="grid h-8 w-8 place-items-center rounded border hairline text-[var(--muted)] transition hover:text-[var(--foreground)] disabled:opacity-35"><ArrowDown aria-hidden className="h-4 w-4" /></button>
                  </div>
                </li>
              );
            })}
          </ol>
          {!entries.length ? <p className="mt-5 rounded-md border border-dashed hairline p-5 text-sm text-[var(--muted)]">No Journey entries yet. Add your first milestone.</p> : null}
        </section>

        <section aria-labelledby="edit-journey-heading" className="surface min-w-0 rounded-lg p-5 sm:p-6">
          {selected ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Edit Journey entry</p>
                  <h2 id="edit-journey-heading" className="mt-2 text-2xl font-semibold">{selected.title || "New timeline entry"}</h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">Changes appear in your public Journey after saving.</p>
                </div>
                <p className="rounded-full border hairline px-3 py-1.5 text-xs text-[var(--muted)]">Position {position} of {entries.length}</p>
              </div>

              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                <label className="min-w-0">
                  <span className="text-sm font-semibold">Title <span className="text-red-500">*</span></span>
                  <input aria-label="Title" required minLength={3} value={selected.title} onChange={(event) => updateSelected("title", event.target.value)} className="mt-2 h-11 w-full rounded-md border hairline bg-[var(--panel-strong)] px-3 outline-none focus:border-[var(--accent)]" />
                </label>
                <label className="min-w-0">
                  <span className="text-sm font-semibold">Year or period <span className="text-red-500">*</span></span>
                  <input aria-label="Year or period" required minLength={3} placeholder="2025–Present" value={selected.period} onChange={(event) => updateSelected("period", event.target.value)} className="mt-2 h-11 w-full rounded-md border hairline bg-[var(--panel-strong)] px-3 font-mono outline-none focus:border-[var(--accent)]" />
                  <span className="mt-1.5 block text-xs leading-5 text-[var(--muted)]">Examples: 2027 · 2025–Present · Summer 2024</span>
                </label>
              </div>

              <label className="mt-5 block">
                <span className="text-sm font-semibold">Signal <span className="text-red-500">*</span></span>
                <input aria-label="Signal" required minLength={2} placeholder="Product · Strategy · Leadership" value={selected.signal} onChange={(event) => updateSelected("signal", event.target.value)} className="mt-2 h-11 w-full rounded-md border hairline bg-[var(--panel-strong)] px-3 outline-none focus:border-[var(--accent)]" />
                <span className="mt-1.5 block text-xs text-[var(--muted)]">A short cue shown alongside this entry.</span>
              </label>

              <div className="mt-5">
                <MarkdownEditor label="Description" value={selected.description} onChange={(value) => updateSelected("description", value)} refineContext={{ kind: "timeline", field: "description" }} required minRows={6} placeholder="Describe this role, project, or milestone…" />
              </div>

              <section aria-labelledby="journey-preview-heading" className="mt-7 border-t hairline pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 id="journey-preview-heading" className="font-semibold">Public timeline preview</h3>
                  <a href="/timeline" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-medium text-cobalt-600 hover:underline dark:text-cobalt-300">View public Journey <ExternalLink aria-hidden className="h-3.5 w-3.5" /></a>
                </div>
                <article className={`surface relative mt-3 overflow-hidden rounded-lg p-4 ${futureYear ? "timeline-future-card timeline-future-glow" : ""}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    {futureYear ? <span className="timeline-future-planned">Planned</span> : null}
                    <time dateTime={futureYear ? String(futureYear) : undefined} className={`font-mono ${futureYear ? "timeline-future-year" : "text-xs uppercase tracking-[0.14em] text-sage-700 dark:text-sage-300"}`}>{selected.period || "Year or period"}</time>
                  </div>
                  <h4 className="mt-2 text-lg font-semibold">{selected.title || "Entry title"}</h4>
                  {selected.signal ? <p className="mt-1 text-sm font-medium text-cobalt-600 dark:text-cobalt-300">{selected.signal}</p> : null}
                  {selected.description ? <MarkdownText text={selected.description} className="mt-2 text-sm text-[var(--muted)]" /> : <p className="mt-2 text-sm text-[var(--muted)]">Your description will appear here.</p>}
                </article>
              </section>
            </>
          ) : (
            <div className="grid min-h-80 place-items-center text-center">
              <div><h2 id="edit-journey-heading" className="text-xl font-semibold">Select a Journey entry</h2><p className="mt-2 text-sm text-[var(--muted)]">Choose an entry from the list or add a new one.</p></div>
            </div>
          )}
        </section>
      </div>

      <div className="sticky bottom-0 z-20 mt-5 flex flex-col gap-3 border-t hairline bg-[color-mix(in_srgb,var(--background),transparent_5%)] px-2 py-4 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
        <p role="status" aria-live="polite" className="min-h-5 text-sm text-[var(--muted)]">{message || (hasUnsavedChanges ? "Unsaved changes." : "All changes saved.")}</p>
        <div className="flex gap-3">
          <button type="button" onClick={restoreSaved} disabled={!hasUnsavedChanges || saving || readOnly} className="h-11 rounded-md border hairline px-4 text-sm font-medium transition hover:border-[var(--accent)] disabled:opacity-45">Discard</button>
          <button type="button" onClick={save} disabled={!hasUnsavedChanges || saving || readOnly || !selected} className="h-11 rounded-md bg-ink-900 px-5 text-sm font-semibold text-white transition hover:bg-cobalt-600 disabled:opacity-45 dark:bg-ink-50 dark:text-ink-950">{saving ? "Saving…" : "Save changes"}</button>
        </div>
      </div>
    </div>
  );
}
