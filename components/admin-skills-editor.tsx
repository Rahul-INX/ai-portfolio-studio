"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Plus } from "lucide-react";
import { readApiResponse } from "@/lib/api-response";
import type { SkillSignal } from "@/lib/types";

type DraftSkill = SkillSignal & { clientKey: string };

function toDrafts(skills: SkillSignal[]): DraftSkill[] {
  return skills.map((skill, index) => ({ ...skill, clientKey: skill.id ?? `fallback-${index}` }));
}

function sameFields(left: SkillSignal, right: SkillSignal) {
  return left.name === right.name && left.category === right.category && left.level === right.level && left.weight === right.weight;
}

function initialSkillKey(skills: SkillSignal[], requested?: string) {
  const index = skills.findIndex((skill) => skill.id === requested || skill.name === requested);
  const selectedIndex = index < 0 ? 0 : index;
  return skills[selectedIndex]?.id ?? (skills.length ? `fallback-${selectedIndex}` : "");
}

export function AdminSkillsEditor({ initialSkills, initialSelected, initialCreate = false }: { initialSkills: SkillSignal[]; initialSelected?: string; initialCreate?: boolean }) {
  const router = useRouter();
  const nameInput = useRef<HTMLInputElement>(null);
  const focusNewSkill = useRef(false);
  const [skills, setSkills] = useState(() => {
    const current = toDrafts(initialSkills);
    return initialCreate ? [{ clientKey: "new-initial", name: "", category: "", level: null, weight: null }, ...current] : current;
  });
  const [savedSkills, setSavedSkills] = useState(() => toDrafts(initialSkills));
  const [selectedKey, setSelectedKey] = useState(() => initialCreate ? "new-initial" : initialSkillKey(initialSkills, initialSelected));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(initialCreate ? "Unsaved changes." : "");
  const readOnly = initialSkills.some((skill) => !skill.id);
  const selected = skills.find((skill) => skill.clientKey === selectedKey);
  const savedSelected = savedSkills.find((skill) => skill.clientKey === selectedKey);
  const hasUnsavedChanges = Boolean(selected && (!savedSelected || !sameFields(selected, savedSelected)));

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (!focusNewSkill.current) return;
    focusNewSkill.current = false;
    nameInput.current?.scrollIntoView({ block: "center", behavior: "instant" });
    nameInput.current?.focus();
  }, [selectedKey]);

  function restoreSaved() {
    setSkills(savedSkills);
    setSelectedKey(savedSkills[0]?.clientKey ?? "");
    setMessage("");
  }

  function selectSkill(key: string) {
    if (key === selectedKey) return;
    if (hasUnsavedChanges && !window.confirm("Discard your unsaved skill changes?")) return;
    if (hasUnsavedChanges) restoreSaved();
    setSelectedKey(key);
    setMessage("");
  }

  function addSkill() {
    if (readOnly) return;
    if (hasUnsavedChanges && !window.confirm("Discard your unsaved skill changes?")) return;
    const base = hasUnsavedChanges ? savedSkills : skills;
    const skill: DraftSkill = { clientKey: `new-${Date.now()}`, name: "", category: "", level: null, weight: null };
    focusNewSkill.current = true;
    setSkills([skill, ...base]);
    setSelectedKey(skill.clientKey);
    setMessage("Unsaved changes.");
  }

  function updateSelected(field: "name" | "category" | "level" | "weight", value: string | number | null) {
    if (!selected) return;
    setSkills((current) => current.map((skill) => skill.clientKey === selected.clientKey ? { ...skill, [field]: value } : skill));
    setMessage("Unsaved changes.");
  }

  async function save() {
    if (!selected || readOnly) return;
    setSaving(true);
    setMessage("Saving changes…");
    try {
      const response = await fetch("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "skill", id: selected.id, name: selected.name, category: selected.category, level: selected.level, weight: selected.weight }),
      });
      const result = await readApiResponse<{ item: SkillSignal }>(response);
      const saved = { ...result.item, clientKey: result.item.id ?? selected.clientKey };
      setSkills((current) => current.map((skill) => skill.clientKey === selected.clientKey ? saved : skill));
      setSavedSkills((current) => savedSelected
        ? current.map((skill) => skill.clientKey === selected.clientKey ? saved : skill)
        : [saved, ...current]);
      setSelectedKey(saved.clientKey);
      setMessage("Saved.");
      if (!selected.id && saved.id) router.replace(`/admin/skills?record=${encodeURIComponent(saved.id)}`);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the skill. Your edits are still here.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-8 pb-28">
      <div className="grid gap-6 lg:grid-cols-[minmax(18rem,0.78fr)_minmax(0,1.5fr)]">
        <section aria-labelledby="skills-list-heading" className="surface min-w-0 rounded-lg p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="skills-list-heading" className="text-xl font-semibold">Skills <span className="text-sm font-normal text-[var(--muted)]">({skills.length})</span></h2>
              <p className="mt-1 text-sm text-[var(--muted)]">Select a skill to edit its public category and AI signals.</p>
            </div>
            <button type="button" onClick={addSkill} disabled={readOnly || saving} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md bg-ink-900 px-3 text-sm font-medium text-white transition hover:bg-cobalt-600 disabled:opacity-50 dark:bg-ink-50 dark:text-ink-950">
              <Plus aria-hidden className="h-4 w-4" /> Add skill
            </button>
          </div>

          {readOnly ? <p role="status" className="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">Skills are read-only while the database is unavailable.</p> : null}
          <ul aria-label="Skills" className="mt-5 space-y-2">
            {skills.map((skill) => (
              <li key={skill.clientKey}>
                <button type="button" aria-pressed={skill.clientKey === selectedKey} onClick={() => selectSkill(skill.clientKey)} className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${skill.clientKey === selectedKey ? "border-sage-500/80 bg-sage-500/10" : "border-[var(--line)] hover:border-[var(--line-strong)]"}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{skill.name || "New skill"}</span>
                    <span className="mt-1 block truncate text-xs text-[var(--muted)]">{skill.category || "No category"}</span>
                  </span>
                  <span className="shrink-0 rounded-full border hairline px-2 py-1 font-mono text-xs text-[var(--muted)]">{skill.level === null ? "Unrated" : `Level ${skill.level}`}</span>
                </button>
              </li>
            ))}
          </ul>
          {!skills.length ? <p className="mt-5 rounded-md border border-dashed hairline p-5 text-sm text-[var(--muted)]">No skills yet. Add your first skill.</p> : null}
        </section>

        <section aria-labelledby="edit-skill-heading" className="surface min-w-0 rounded-lg p-5 sm:p-6">
          {selected ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Edit skill</p>
                  <h2 id="edit-skill-heading" className="mt-2 text-2xl font-semibold">{selected.name || "New skill"}</h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">Changes to saved skills appear on the public Journey and CV.</p>
                </div>
                <a href="/timeline#skills" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-medium text-cobalt-600 hover:underline dark:text-cobalt-300">View public Skills <ExternalLink aria-hidden className="h-3.5 w-3.5" /></a>
              </div>

              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                <label className="min-w-0">
                  <span className="text-sm font-semibold">Name <span className="text-red-500">*</span></span>
                  <input ref={nameInput} aria-label="Name" required minLength={2} value={selected.name} onChange={(event) => updateSelected("name", event.target.value)} className="mt-2 h-11 w-full rounded-md border hairline bg-[var(--panel-strong)] px-3 outline-none focus:border-[var(--accent)]" />
                </label>
                <label className="min-w-0">
                  <span className="text-sm font-semibold">Category <span className="text-red-500">*</span></span>
                  <input aria-label="Category" required minLength={2} value={selected.category} onChange={(event) => updateSelected("category", event.target.value)} className="mt-2 h-11 w-full rounded-md border hairline bg-[var(--panel-strong)] px-3 outline-none focus:border-[var(--accent)]" />
                </label>
                <label className="min-w-0">
                  <span className="text-sm font-semibold">AI proficiency signal</span>
                  <span className="mt-1 block text-xs leading-5 text-[var(--muted)]">Optional owner-set proficiency signal (1–100); leave blank until calibrated. It is not a verified test score.</span>
                  <input aria-label="Level" type="number" min={1} max={100} step={1} value={selected.level ?? ""} onChange={(event) => updateSelected("level", event.target.value === "" ? null : Number(event.target.value))} className="mt-2 h-11 w-full rounded-md border hairline bg-[var(--panel-strong)] px-3 outline-none focus:border-[var(--accent)]" />
                </label>
                <label className="min-w-0">
                  <span className="text-sm font-semibold">AI priority</span>
                  <span className="mt-1 block text-xs leading-5 text-[var(--muted)]">Optional AI priority (1–10); leave blank until you set its relative importance.</span>
                  <input aria-label="AI priority" type="number" min={1} max={10} step={1} value={selected.weight ?? ""} onChange={(event) => updateSelected("weight", event.target.value === "" ? null : Number(event.target.value))} className="mt-2 h-11 w-full rounded-md border hairline bg-[var(--panel-strong)] px-3 outline-none focus:border-[var(--accent)]" />
                </label>
              </div>

              <section aria-labelledby="skill-preview-heading" className="mt-7 border-t hairline pt-5">
                <h3 id="skill-preview-heading" className="font-semibold">Public preview</h3>
                <p className="mt-1 text-sm text-[var(--muted)]">The Journey page groups skills under this category.</p>
                <div className="surface mt-3 rounded-lg p-4">
                  <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--muted)]">{selected.category || "Category"}</p>
                  <span className="mt-3 inline-flex rounded-full border hairline px-3 py-1.5 text-sm">{selected.name || "Skill name"}</span>
                </div>
              </section>
            </>
          ) : (
            <div className="grid min-h-80 place-items-center text-center">
              <div><h2 id="edit-skill-heading" className="text-xl font-semibold">Select a skill</h2><p className="mt-2 text-sm text-[var(--muted)]">Choose a skill from the list or add a new one.</p></div>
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
