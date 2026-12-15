import { expect, test, type Locator } from "@playwright/test";

async function expectAccessibleLinkContrast(links: Locator) {
  const ratios = await links.evaluateAll((anchors) => {
    const luminance = (color: string) => {
      const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    return anchors.map((anchor) => {
      const foreground = getComputedStyle(anchor).color;
      const background = getComputedStyle(anchor.closest("article")!).backgroundColor;
      const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    });
  });
  expect(ratios.length).toBeGreaterThan(0);
  expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
}

const result = {
  overallScore: 72,
  fitLabel: "Good Fit",
  confidence: "High",
  verdict: "Public portfolio evidence supports the core work while leaving a few areas to validate.",
  dimensions: ["Python", "Retrieval systems", "Production delivery"].map((name) => ({
    name,
    category: "Technical",
    priority: "Must have",
    weight: 4,
    evidenceStandard: "Show a shipped project with clear implementation evidence.",
    score: 72,
    status: "Moderate",
    rationale: "Relevant public evidence supports this role requirement.",
    matchedSignals: [name],
  })),
  topEvidence: [{
    title: "Retrieval augmented generation platform",
    type: "project",
    url: "/project/askmax-document-rag",
    matchReason: "This project demonstrates retrieval, document processing, and deployment decisions across a complete system.",
    matchedSignals: ["retrieval", "document processing"],
  }],
  alignmentNotes: [{ requirement: "Python", status: "Aligned", note: "The project evidence includes Python implementation details." }],
  gaps: ["Validate ownership of production monitoring."],
  interviewQuestions: ["How did you evaluate retrieval quality?", "What would you monitor after launch?"],
  sources: [],
  fairnessNotes: ["This score reflects public evidence only.", "It is not a hiring decision."],
  mode: "deterministic-fallback",
};

const intelligence = {
  version: "job-fit-intelligence-v1",
  summary: "Evidence-led test assessment.",
  metadata: { company: "Example Co", role: "AI Engineer", location: "Remote", requirementCount: 3 },
  scoring: { fitScore: 72, evidenceConfidence: 70, marketLeverage: null, opportunityUpside: null },
  audit: result,
  requirementEvidence: [],
  advocacy: { label: "Why Rahul", claims: [] },
  research: {
    status: "complete",
    citations: [{ title: "Example market report", url: "https://example.com/report", excerpt: "Market source", sourceTier: "market", categories: ["market"], retrievedAt: "2026-12-15T00:00:00.000Z" }],
    insights: ["Hiring signal one", "Hiring signal two", "Hiring signal three"].map((heading) => ({
      heading,
      analysis: "A longer market observation that provides context and evidence for the role without creating an unsupported score.",
      implication: "Connect the portfolio proof to this hiring signal during recruiter review.",
      citations: ["https://example.com/report"],
    })),
    note: "Research is available.",
  },
};

async function installFitResponse(page: import("@playwright/test").Page) {
  await page.route("**/api/job-fit", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      result,
      intelligence,
      inquiry: { id: "ui-test-inquiry", persisted: true, status: "ready", briefAvailable: true, sourceAvailable: true },
    }),
  }));
  await page.route("**/api/job-fit/inquiries/ui-test-inquiry/events", (route) => route.fulfill({
    status: 200,
    contentType: "text/event-stream",
    body: "",
  }));
  await page.route("**/api/job-fit/inquiries/ui-test-inquiry/share", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ url: "/job-fit/share/ui-test-token" }),
  }));
}

test("Job Fit evidence and market signals are scan-friendly and readable in both themes", async ({ page }) => {
  await installFitResponse(page);
  await page.goto("/job-fit");
  await page.getByLabel(/paste jd text/i).fill("Role: AI Engineer\nCompany: Example Co\n" + "Build and evaluate retrieval systems with Python and deliver reliable production services. ".repeat(2));
  await page.getByRole("button", { name: /generate fit brief/i }).click();

  await expect(page.getByRole("heading", { name: "Hiring signal one" })).toBeVisible();
  await expect(page.getByText("Recruiter takeaway").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /retrieval augmented generation platform/i })).toBeVisible();
  await expect(page.getByText("This project demonstrates retrieval, document processing, and deployment decisions across a complete system.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hiring signal three" })).toBeVisible();

  const marketLinks = page.locator('section[aria-label="Current market research"] a');
  const proofLinks = page.getByRole("heading", { name: "Portfolio evidence worth opening" }).locator("xpath=../../..").locator("article a");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => document.documentElement.classList.toggle("dark", value === "dark"), theme);
    await expectAccessibleLinkContrast(marketLinks);
    await expectAccessibleLinkContrast(proofLinks);
  }
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(1);
  }
});

test("recruiter brief URL copies exactly and stays visible when clipboard access fails", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await installFitResponse(page);
  await page.goto("/job-fit");
  await page.getByLabel(/paste jd text/i).fill("Build and evaluate retrieval systems with Python and deliver reliable production services. ".repeat(2));
  await page.getByRole("button", { name: /generate fit brief/i }).click();
  await page.getByRole("button", { name: /create 14-day brief link/i }).click();

  const link = page.getByRole("link", { name: "http://127.0.0.1:3100/job-fit/share/ui-test-token" });
  await expect(link).toBeVisible();
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("http://127.0.0.1:3100/job-fit/share/ui-test-token");

  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied")) } }));
  await page.getByRole("button", { name: "Copied" }).click();
  await expect(page.locator('p[role="alert"]')).toContainText(/copy was blocked/i);
  await expect(link).toBeVisible();
});

test("Job Fit follow-up renders streamed Markdown", async ({ page }) => {
  await installFitResponse(page);
  await page.route("**/api/job-fit/inquiries/ui-test-inquiry/chat", (route) => route.fulfill({
    contentType: "text/plain",
    body: "### Evidence\n\nLead with **AskMax** and review [the project](/project/askmax-document-rag).\n\n- Grounded answers\n- Production delivery",
  }));
  await page.goto("/job-fit");
  await page.getByLabel(/paste jd text/i).fill("Build and evaluate retrieval systems with Python and deliver reliable production services. ".repeat(2));
  await page.getByRole("button", { name: /generate fit brief/i }).click();
  await page.getByPlaceholder(/ask about fit, evidence, gaps/i).fill("Which project should I lead with?");
  await page.getByRole("button", { name: "Send" }).click();

  const conversation = page.getByRole("region", { name: "Job Fit follow-up chat" });
  await expect(conversation.getByRole("heading", { name: "Evidence" })).toBeVisible();
  await expect(conversation.getByText("AskMax", { exact: true })).toHaveCSS("font-weight", "600");
  await expect(conversation.getByRole("link", { name: "the project" })).toHaveAttribute("href", "/project/askmax-document-rag");
  await expect(conversation.getByRole("listitem")).toHaveCount(2);
});

test("Copilot glow distinguishes the launcher and reading panel and stops for reduced motion", async ({ page }) => {
  await page.goto("/");
  const launcher = page.getByRole("button", { name: "Open portfolio assistant" });
  await expect(launcher).toHaveClass(/assistant-launcher-glow/);
  await launcher.click();
  const dialog = page.getByRole("dialog", { name: /ask .* portfolio/i });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("xpath=..")).toHaveClass(/assistant-dialog-glow/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const motion = await page.evaluate(() => ({
    launcher: getComputedStyle(document.querySelector(".assistant-launcher-glow")!, "::before").animationName,
    dialog: getComputedStyle(document.querySelector(".assistant-dialog-glow")!, "::before").animationName,
  }));
  expect(motion).toEqual({ launcher: "none", dialog: "none" });
});
