"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import type { PortfolioTextContext } from "@/lib/portfolio-safety";

export function AiTextRefineButton({ label, value, context, onRefined, onBusyChange }: { label: string; value: string; context?: PortfolioTextContext; onRefined: (value: string) => void; onBusyChange?: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refine() {
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    try {
      const form = new FormData();
      form.set("mode", "refine");
      form.set("label", label);
      form.set("value", value);
      if (context) {
        form.set("contentKind", context.kind);
        form.set("contentField", context.field);
      }
      const response = await fetch("/api/admin/portfolio-safety", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not refine this text.");
      onRefined(result.text);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not refine this text.");
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return <span className="inline-flex items-center gap-2"><button type="button" onClick={refine} disabled={busy || !value.trim()} aria-label={`Refine ${label} with AI`} className="inline-flex h-8 items-center gap-1.5 rounded-md border hairline px-2.5 text-xs font-medium disabled:opacity-50"><Sparkles aria-hidden className="h-3.5 w-3.5" />{busy ? "Refining…" : "AI refine"}</button>{error ? <span role="status" className="text-xs text-red-600">{error}</span> : null}</span>;
}
