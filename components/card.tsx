"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import type { ExplorerItem } from "@/lib/types";
import { ContextualEditLink } from "@/components/contextual-edit-link";
import { useEditMode } from "@/components/edit-mode-provider";
import { InlineContentField } from "@/components/inline-content-field";
import { markdownToPlainText } from "@/lib/markdown";
import { resolveOptimizedPortfolioMedia } from "@/lib/media";
import { projectProof } from "@/lib/project-evidence";

const kindLabel: Record<ExplorerItem["kind"], string> = {
  project: "Project",
  "case-study": "Case Study",
  experiment: "Experiment",
  blog: "Blog",
  dashboard: "Dashboard"
};

export function ContentCard({ item, showImage = false }: { item: ExplorerItem; showImage?: boolean }) {
  const { editMode } = useEditMode();
  const href = `/${item.kind}/${item.slug}`;
  const summary = "summary" in item ? item.summary : item.excerpt;
  const readableSummary = markdownToPlainText(summary);
  const projectMetric = item.kind === "project" ? item.metrics.find((metric) => metric.accent) ?? item.metrics[0] : undefined;
  const imageUrl = resolveOptimizedPortfolioMedia(item.imageUrl);
  const evidence =
    item.kind === "project" ? item.businessImpact :
    item.kind === "case-study" ? item.businessValue :
    item.kind === "experiment" ? item.findings :
    undefined;
  const stack = item.kind === "project" ? item.techStack : item.tags;
  const proof = item.kind === "project" ? projectProof(item) : null;

  return (
    <article
      aria-label={`Open ${item.title}`}
      className="surface group relative flex min-h-[23rem] flex-col rounded-lg p-6 transition duration-200 hover:-translate-y-0.5 hover:border-[var(--accent)]"
    >
      {!editMode ? <Link href={href} aria-label={`Open ${item.title}`} className="absolute inset-0 z-10 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2" /> : null}
      <div className="flex items-center justify-between gap-4">
        <span
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-support)] px-2.5 py-1 text-xs text-[var(--muted)]"
        >
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden />
          {kindLabel[item.kind]}
        </span>
        <div className="flex items-center gap-2">
        <ContextualEditLink kind={item.kind} record={item.slug} label={item.title} />
        <ArrowUpRight aria-hidden className="h-4 w-4 transition group-hover:text-[var(--accent)]" />
        </div>
      </div>
      {showImage && item.imageUrl ? (
        <div className="relative mt-5 aspect-video overflow-hidden rounded-md border hairline bg-[var(--surface-support)]">
          <Image src={imageUrl} unoptimized={imageUrl.startsWith("/api/media/")} alt={`${item.title} preview`} fill sizes="(min-width: 1024px) 24rem, 90vw" className="object-cover" />
        </div>
      ) : null}
      <h3 className="mt-6 text-2xl font-semibold tracking-[-0.025em]">
        <InlineContentField item={item} field="title" label={`${item.title} title`} value={item.title} />
      </h3>
      <div className="mt-3 line-clamp-3 text-sm leading-6 text-[color-mix(in_srgb,var(--foreground),transparent_28%)]">
        <InlineContentField item={item} field={item.kind === "blog" ? "excerpt" : "summary"} label={`${item.title} summary`} value={summary} displayValue={readableSummary} multiline />
      </div>
      {proof ? (
        <p className={`mt-4 text-xs font-semibold ${proof.tone === "strong" ? "text-[var(--accent)]" : "text-[var(--muted)]"}`}>
          Public proof · {proof.label}
        </p>
      ) : null}
      {projectMetric ? (
        <div className="mt-5 border-l-2 border-[var(--signal)] pl-3">
          <p className="text-xs text-[var(--muted)]">{projectMetric.label}</p>
          <p className="mt-1 text-base font-semibold">{projectMetric.value}</p>
          <p className="mt-1 text-[0.65rem] text-[var(--muted)]">Portfolio reported · validate in detail</p>
        </div>
      ) : evidence ? (
        <p className="mt-5 line-clamp-2 border-l-2 border-[var(--accent)] pl-3 text-xs leading-5 text-[var(--muted)]">
          {markdownToPlainText(evidence)}
        </p>
      ) : null}
      <div className="mt-auto pt-6">
        <p className="mb-2 text-xs font-semibold text-[var(--muted)]">Stack and methods</p>
        <div className="flex flex-wrap gap-2">
        {stack.slice(0, 4).map((tag) => (
          <span key={tag} className="rounded-md bg-[color-mix(in_srgb,var(--accent-soft),transparent_72%)] px-2.5 py-1 text-xs">
            {tag}
          </span>
        ))}
        </div>
      </div>
    </article>
  );
}
