import { z, ZodError } from "zod";
import { runJsonWithFallback, type ProviderPrompt } from "@/lib/ai-providers";

export const portfolioReviewKinds = ["project", "case-study", "experiment", "blog", "dashboard"] as const;
export type PortfolioReviewKind = (typeof portfolioReviewKinds)[number];

const shortText = (max: number) => z.string().trim().min(1).max(max);
const tagSchema = z.string().trim().min(2).max(32);
const noteSchema = z.string().trim().min(4).max(180);
const metricSchema = z.object({ label: shortText(80), value: shortText(120), accent: z.boolean().optional() });
const architectureSchema = z.object({
  layers: z.array(shortText(240)),
  principles: z.array(shortText(240)),
  riskControls: z.array(shortText(240)),
});
const commonResponseShape = {
  title: z.string().trim().min(4).max(100),
  tags: z.array(tagSchema).min(1).max(20),
  reviewNotes: z.array(noteSchema),
};

const portfolioDraftResponseSchemas = {
  project: z.object({
    ...commonResponseShape,
    subtitle: z.string().trim().min(10).max(180),
    summary: z.string().trim().min(20).max(700),
    description: z.string().trim().min(20).max(3_000),
    businessImpact: z.string().trim().min(10).max(1_500),
    techStack: z.array(shortText(60)),
    metrics: z.array(metricSchema),
    architectureCanvas: architectureSchema,
  }),
  "case-study": z.object({
    ...commonResponseShape,
    summary: z.string().trim().min(20).max(700),
    problem: z.string().trim().min(10).max(1_200),
    context: z.string().trim().min(10).max(1_200),
    approach: z.string().trim().min(10).max(1_500),
    businessValue: z.string().trim().min(10).max(1_200),
  }),
  experiment: z.object({
    ...commonResponseShape,
    summary: z.string().trim().min(20).max(700),
    hypothesis: z.string().trim().min(10).max(1_000),
    method: z.string().trim().min(10).max(1_500),
    findings: z.string().trim().min(10).max(1_500),
    nextStep: z.string().trim().min(10).max(1_000),
    metrics: z.array(metricSchema),
  }),
  blog: z.object({
    ...commonResponseShape,
    excerpt: z.string().trim().min(20).max(400),
    content: z.string().trim().min(20).max(5_000),
    seoTitle: z.string().trim().min(8).max(120),
    seoSummary: z.string().trim().min(20).max(300),
  }),
  dashboard: z.object({
    ...commonResponseShape,
    summary: z.string().trim().min(20).max(700),
  }),
} satisfies Record<PortfolioReviewKind, z.ZodTypeAny>;

const finalCommonShape = {
  reviewNotes: z.array(noteSchema).max(5),
};

const portfolioDraftSchemas = {
  project: portfolioDraftResponseSchemas.project.extend({ kind: z.literal("project"),
    ...finalCommonShape,
    techStack: z.array(shortText(60)).max(12),
    metrics: z.array(metricSchema).max(5),
    architectureCanvas: z.object({
      layers: z.array(shortText(240)).max(8),
      principles: z.array(shortText(240)).max(8),
      riskControls: z.array(shortText(240)).max(8),
    }),
  }),
  "case-study": portfolioDraftResponseSchemas["case-study"].extend({ ...finalCommonShape, kind: z.literal("case-study") }),
  experiment: portfolioDraftResponseSchemas.experiment.extend({ ...finalCommonShape, kind: z.literal("experiment"), metrics: z.array(metricSchema).max(5) }),
  blog: portfolioDraftResponseSchemas.blog.extend({ ...finalCommonShape, kind: z.literal("blog") }),
  dashboard: portfolioDraftResponseSchemas.dashboard.extend({ ...finalCommonShape, kind: z.literal("dashboard") }),
} satisfies Record<PortfolioReviewKind, z.ZodTypeAny>;

export type PortfolioSafetyFinding = { type: "redacted" | "review"; label: string };
export type PortfolioDraft = { [K in PortfolioReviewKind]: z.infer<(typeof portfolioDraftSchemas)[K]> }[PortfolioReviewKind];
export type PortfolioTextKind = PortfolioReviewKind | "site-profile" | "timeline" | "skill" | "certification" | "achievement" | "document";
export type PortfolioTextContext = { kind: PortfolioTextKind; field: string };
type PortfolioGenerator = (
  prompt: ProviderPrompt,
  schema: { parse(value: unknown): unknown },
) => Promise<{ text: string; provider: "GEMINI" | "OPENAI" | "ANTHROPIC" | "XAI"; model: string; value: unknown }>;

const replacements: Array<{ label: string; expression: RegExp; replacement: string }> = [
  { label: "email address", expression: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, replacement: "[redacted email]" },
  { label: "phone number", expression: /(?<!\w)(?:\+?\d[\d\s().-]{7,}\d)(?!\w)/g, replacement: "[redacted phone]" },
  { label: "web address", expression: /\b(?:https?:\/\/|www\.)\S+/gi, replacement: "[redacted URL]" },
  { label: "ticket or account identifier", expression: /\b(?:ticket|case|account|customer|client)[ _:#-]*[A-Z0-9-]{4,}\b/gi, replacement: "[redacted identifier]" },
];

export function normalizePortfolioText(value: string) {
  return value.replace(/\u0000/g, " ").replace(/\r\n?/g, "\n").replace(/[\t ]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function unique(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export function redactPortfolioSource(source: string, restrictedTerms: string[] = []) {
  let value = normalizePortfolioText(source);
  const findings: PortfolioSafetyFinding[] = [];
  for (const replacement of replacements) {
    if (replacement.expression.test(value)) {
      value = value.replace(replacement.expression, replacement.replacement);
      findings.push({ type: "redacted", label: replacement.label });
    }
    replacement.expression.lastIndex = 0;
  }
  for (const term of unique(restrictedTerms)) {
    const expression = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    if (expression.test(value)) {
      value = value.replace(expression, "[redacted organization detail]");
      findings.push({ type: "redacted", label: `owner-marked term: ${term}` });
    }
  }
  return { text: value, findings };
}

function safeText(value: string, restrictedTerms: string[]) {
  return redactPortfolioSource(value, restrictedTerms).text;
}

function sanitizeGeneratedValue(value: unknown, restrictedTerms: string[]): unknown {
  if (typeof value === "string") return safeText(value, restrictedTerms);
  if (Array.isArray(value)) return value.map((entry) => sanitizeGeneratedValue(entry, restrictedTerms));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, key === "kind" ? entry : sanitizeGeneratedValue(entry, restrictedTerms)]));
  }
  return value;
}

function uniqueMetrics(metrics: z.infer<typeof metricSchema>[]) {
  const seen = new Set<string>();
  return metrics.filter((metric) => {
    const key = `${metric.label}\0${metric.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizedDraft(kind: PortfolioReviewKind, value: unknown, restrictedTerms: string[]): PortfolioDraft {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Generated draft must be a structured object.");
  const clean: Record<string, unknown> = { ...(sanitizeGeneratedValue(value, restrictedTerms) as Record<string, unknown>), kind };
  const tags = unique(clean.tags as string[]).slice(0, 5);
  const reviewNotes = unique(clean.reviewNotes as string[]).slice(0, 5);

  switch (kind) {
    case "project": {
      const architecture = clean.architectureCanvas as z.infer<typeof architectureSchema>;
      return portfolioDraftSchemas.project.parse({
        ...clean,
        tags,
        reviewNotes,
        techStack: unique(clean.techStack as string[]).slice(0, 12),
        metrics: uniqueMetrics(clean.metrics as z.infer<typeof metricSchema>[]).slice(0, 5),
        architectureCanvas: {
          layers: unique(architecture.layers).slice(0, 8),
          principles: unique(architecture.principles).slice(0, 8),
          riskControls: unique(architecture.riskControls).slice(0, 8),
        },
      });
    }
    case "experiment":
      return portfolioDraftSchemas.experiment.parse({
        ...clean,
        tags,
        reviewNotes,
        metrics: uniqueMetrics(clean.metrics as z.infer<typeof metricSchema>[]).slice(0, 5),
      });
    case "case-study":
      return portfolioDraftSchemas["case-study"].parse({ ...clean, tags, reviewNotes });
    case "blog":
      return portfolioDraftSchemas.blog.parse({ ...clean, tags, reviewNotes });
    case "dashboard":
      return portfolioDraftSchemas.dashboard.parse({ ...clean, tags, reviewNotes });
  }
}

export function portfolioSafetyPrompt(kind: PortfolioReviewKind) {
  const sectionInstructions = {
    project: `Project fields answer different visitor questions: subtitle says what the system does; summary is a compact discovery-card overview; description explains the problem and implementation; businessImpact states the supported outcome without repeating the description; techStack contains only tools named in the source; metrics contain only source-stated outcomes; architectureCanvas.layers lists described components or stages in execution order, principles captures described design choices, and riskControls lists stated safeguards. Use empty metrics or architecture lists when the source gives no evidence.`,
    "case-study": `Keep the case-study fields distinct: summary previews the story; problem describes the user's need; context explains the constraints or setting; approach describes the work; business value (businessValue) states the source-supported result.`,
    experiment: `Keep experiment fields distinct: summary previews the test; hypothesis is the claim being tested; method is the described procedure; findings contain only reported observations; nextStep is an explicit follow-up or a clearly labeled recommendation. Metrics must be directly stated in the source; return an empty list when none are reported.`,
    blog: `Create the full article, not only an excerpt. The excerpt is a short preview, content is a coherent article with useful headings, seoTitle is concise, and seoSummary describes the article without adding claims. Do not add generic filler to reach a target length.`,
    dashboard: `Write a concise summary that tells visitors what the dashboard represents and which evidence it helps them inspect. Do not invent data sources, refresh cadence, or findings.`,
  } satisfies Record<PortfolioReviewKind, string>;

  return `Create a complete, public-safe ${kind} draft for a portfolio visitor evaluating the work.

The supplied notes have already been mechanically redacted, but may still include private or company-specific material. First identify the stated problem, users, contribution, components and sequence, methods, outcomes, tools, risks, and evidence. Map each fact only to the relevant output section; do not repeat one paragraph across fields.

Rules:
- Never name or infer a company, client, customer, product, internal system, employee, location, contact, URL, ticket, account, proprietary dataset, revenue, or confidential metric.
- Do not fabricate results, scale, team size, ownership, production status, dates, URLs, metrics, risks, controls, or tools.
- Preserve uncertainty. If a required field cannot be supported, write a clear draft for owner completion and add a specific review note; do not turn an unknown into a claim.
- Return 1–5 tags that are broadly public technical topics, not organization or product names.
- Preserve Markdown line breaks from the source. For long narrative fields, make copy easy to scan with short paragraphs, descriptive level-two headings when a field contains multiple topics or stages, bullet lists for parallel items or steps, and bold for only a few useful phrases. Do not force Markdown into short summaries, labels, metrics, or other compact fields; never add decoration that changes meaning.
- ` + sectionInstructions[kind] + `
- reviewNotes must identify concrete source gaps and claims the owner should verify before publishing.
- Return only JSON matching the requested schema. This is a draft for owner review, never a confidentiality certification.`;
}

export async function reviewPortfolioSource(
  input: { source: string; kind: PortfolioReviewKind; restrictedTerms?: string[] },
  run: PortfolioGenerator = runJsonWithFallback,
) {
  const redacted = redactPortfolioSource(input.source, input.restrictedTerms);
  const fullSchema = portfolioDraftResponseSchemas[input.kind] as z.ZodObject<z.ZodRawShape>;
  const fields = Object.keys(fullSchema.shape).filter((field) => field !== "tags" && field !== "reviewNotes");
  const narrativeFields = fields.filter((field) => ["title", "subtitle", "summary", "description", "problem", "context", "excerpt", "content", "hypothesis", "method"].includes(field));
  const groups = [narrativeFields, [...fields.filter((field) => !narrativeFields.includes(field)), "tags", "reviewNotes"]];
  const results = await Promise.all(groups.map(async (group) => {
    const schema = fullSchema.pick(Object.fromEntries(group.map((field) => [field, true])) as Record<string, true>);
    const prompt: ProviderPrompt = {
      system: portfolioSafetyPrompt(input.kind),
      messages: [{ role: "user", content: `Create only these fields: ${group.join(", ")}.\n\nCreate a public-safe ${input.kind} draft from this redacted source:\n\n${redacted.text}` }],
      temperature: 0.1,
      jsonSchema: z.toJSONSchema(schema),
      timeoutMs: 30_000,
      enforceQuota: true,
    };
    for (let attempt = 0; ; attempt += 1) {
      try { return await run(prompt, schema); }
      catch (error) {
        if (attempt > 0 || (!(error instanceof ZodError) && !(error instanceof SyntaxError))) throw error;
        const issues = error instanceof ZodError ? error.issues.map((issue) => `${issue.path.join(".") || "response"}: ${issue.code}`).join(", ") : "response: invalid_json";
        prompt.messages.push({ role: "user", content: `Your previous response failed validation (${issues}). Return valid JSON for the requested fields only.` });
      }
    }
  }));
  const value = Object.assign({}, ...results.map((result) => result.value as object));
  const draft = normalizedDraft(input.kind, value, input.restrictedTerms ?? []);
  const outputFindings = redactPortfolioSource(JSON.stringify(value), input.restrictedTerms).findings;
  return {
    draft,
    provider: results[0].provider,
    model: [...new Set(results.map((result) => result.model))].join(", "),
    findings: unique([...redacted.findings, ...outputFindings].map((finding) => `${finding.type}:${finding.label}`)).map((entry) => {
      const [type, label] = entry.split(":", 2);
      return { type: type as PortfolioSafetyFinding["type"], label };
    }),
    requiresOwnerReview: true,
  };
}

const refinementInstructions: Record<string, string> = {
  "project.subtitle": "Keep this as one plain-text sentence naming the product and audience. Do not use headings, bullets, or bold text.",
  "project.summary": "Keep this as a compact discovery-card paragraph. Use at most one bold phrase; do not add headings or lists.",
  "project.description": "Structure multi-part project copy with short paragraphs, useful level-two headings, and bullets for parallel capabilities or implementation steps. Bold only a few key phrases. Do not repeat the summary or invent sections without source facts.",
  "project.businessImpact": "Lead with the source-supported outcome. Use a short paragraph or a small bullet list when there are distinct outcomes; keep every number and qualification exact.",
  "case-study.summary": "Keep this as a short story preview in one paragraph, without headings or bullets.",
  "case-study.problem": "State the user's problem directly in one or two short paragraphs. Do not solve or restate it as the approach.",
  "case-study.context": "Explain only the source-supported setting and constraints in concise prose. Use bullets only for multiple distinct constraints.",
  "case-study.approach": "Describe the work in an ordered, scannable sequence. Use headings or bullets for distinct stages; bold only a few meaningful terms.",
  "case-study.businessValue": "State only the supported result or value. Prefer a concise paragraph; use bullets only for separate outcomes.",
  "experiment.summary": "Keep this as a compact experiment preview in one paragraph.",
  "experiment.hypothesis": "State the testable hypothesis in one direct sentence. Do not add headings or claims about results.",
  "experiment.method": "Present the method as a short ordered sequence or bullets when it contains multiple steps. Keep tools and procedures source-grounded.",
  "experiment.findings": "Separate observed findings from interpretation. Use bullets for distinct observations and preserve uncertainty.",
  "experiment.nextStep": "Keep this to an explicit follow-up or clearly labeled recommendation; do not imply that planned work is complete.",
  "blog.excerpt": "Keep this as a plain-text article preview. Do not add headings, Markdown emphasis, or information not covered by the article.",
  "blog.content": "Format as a readable Markdown article with descriptive level-two headings, short paragraphs, and lists where they help scanning. Bold a few useful phrases, not whole sentences. Preserve every source fact and avoid generic filler.",
  "blog.seoTitle": "Keep this as a concise plain-text search title. Do not use Markdown.",
  "blog.seoSummary": "Keep this as a clear plain-text search description with no Markdown or new claims.",
  "dashboard.summary": "Keep this as a concise plain-text explanation of what the dashboard represents. Do not invent data sources, update cadence, or findings.",
  "timeline.description": "Make the milestone description easy to scan with short paragraphs and bullets for distinct responsibilities or outcomes. Use bold sparingly and preserve dates and uncertainty.",
  "achievement.summary": "Use concise proof-focused prose. Use a short list only when there are distinct documented outcomes; do not add credentials or claims.",
  "site-profile.heroSummary": "Keep this recruiter-facing profile summary concise and readable in its single-column display. Use short prose, not headings or lists.",
  "site-profile.explorerDescription": "Keep this as a short plain-text introduction to the work index. Do not use headings or lists.",
  "site-profile.homeSystemsDescription": "Keep this to one or two concise plain-text sentences suitable for the homepage section.",
  "site-profile.timelineDescription": "Keep this as a concise plain-text introduction to career milestones.",
  "site-profile.jobFitDescription": "Keep this as a concise plain-text explanation of the Job Fit workflow and its limits.",
};

export async function refinePortfolioText(input: { label: string; value: string; context?: PortfolioTextContext }, run: PortfolioGenerator = runJsonWithFallback) {
  const schema = z.object({ text: z.string().trim().min(1).max(12_000) });
  const fieldContext = input.context ? `${input.context.kind}.${input.context.field}` : "";
  const formatInstruction = refinementInstructions[fieldContext] ?? "Keep the original content type and formatting appropriate to the field. Preserve existing Markdown; do not force headings or lists into short text.";
  const prompt: ProviderPrompt = {
    system: `Improve the supplied portfolio text so it is engaging, concise, easy to scan, and useful to site visitors. Preserve facts, numbers, links, named tools, uncertainty, and Markdown structure. Do not add claims or remove important meaning. For ${(fieldContext || input.label).replace(/\./g, " ")}: ${formatInstruction} Return only JSON matching the schema.`,
    messages: [{ role: "user", content: `Refine the ${input.label} text while preserving its facts${fieldContext ? ` (${fieldContext})` : ""}:\n\n${input.value}` }],
    temperature: 0.2,
    jsonSchema: z.toJSONSchema(schema),
    timeoutMs: 30_000,
    enforceQuota: true,
  };
  for (let attempt = 0; ; attempt += 1) {
    try {
      const result = (await run(prompt, schema)).value as { text: string };
      const source = input.value.replace(/https?:\/\/[^\s)]+/g, " ");
      const output = result.text.replace(/https?:\/\/[^\s)]+/g, " ");
      const numbers: string[] = source.match(/\b\d[\d,]*(?:\.\d+)?(?:\s?(?:%|[KkMm](?:\+)?))?/g) ?? [];
      const outputNumbers: string[] = output.match(/\b\d[\d,]*(?:\.\d+)?(?:\s?(?:%|[KkMm](?:\+)?))?/g) ?? [];
      const links = Array.from(input.value.matchAll(/\]\(([^)]+)\)/g), (match) => match[1] ?? "").filter(Boolean);
      // shortcut: trim sentence punctuation after bare URLs, upgrade if the portfolio intentionally uses punctuation at a URL's end.
      const rawUrls: string[] = (input.value.match(/https?:\/\/[^\s)]+/g) ?? []).map((url) => url.replace(/[.,!?;:]+$/, ""));
      const missing = [...numbers.filter((number) => !outputNumbers.includes(number)), ...[...links, ...rawUrls].filter((link) => !result.text.includes(link))];
      if (!missing.length) return result;
      if (attempt > 0) throw new Error("AI refinement must preserve every source number or link.");
      prompt.messages.push({ role: "user", content: `The previous refinement omitted or changed required source facts. Preserve these exactly: ${missing.join(", ")}. Return the complete refined field again.` });
    }
    catch (error) {
      if (attempt > 0 || (!(error instanceof ZodError) && !(error instanceof SyntaxError))) throw error;
      prompt.messages.push({ role: "user", content: "The previous response failed schema validation. Return valid JSON with a nonempty text field." });
    }
  }
}
