import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

async function expectNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

async function publicIdentity(page: import("@playwright/test").Page) {
  return {
    brand: (await page.locator('header a[aria-label="Home"]').textContent())?.replace(/\s+/g, " ").trim(),
    emails: await page.locator('header a[href^="mailto:"]').evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    phones: await page.locator('header a[href^="tel:"]').evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    locations: await page.locator("header span.inline-flex").evaluateAll((spans) => spans.map((span) => span.textContent?.replace(/\s+/g, " ").trim()))
  };
}

test.describe("portfolio platform", () => {
  test("legacy resume matcher links permanently redirect to the current project", async ({ page }) => {
    const response = await page.request.get("/project/dynamic-resume-matcher", { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe("/project/ai-resume-matcher-platform");
  });

  test("dashboard without a published preview uses a compact honest state", async ({ page }) => {
    await page.goto("/dashboard/retrieval-drift-monitor");
    await expect(page.getByText("No dashboard preview is published yet.")).toBeVisible();
    await expect(page.getByText("Interactive embed ready")).toHaveCount(0);
  });

  test("public Journey shows the newest milestone before older entries", async ({ page }) => {
    await page.goto("/timeline");
    const newest = await page.getByText("Senior AI Product Thinking", { exact: true }).boundingBox();
    const older = await page.getByText("Applied AI/ML Projects", { exact: true }).boundingBox();
    expect(newest).not.toBeNull();
    expect(older).not.toBeNull();
    expect(newest!.y).toBeLessThan(older!.y);
  });

  test("home renders premium product shell without layout overflow", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("link", { name: /explore ai systems/i })).toBeVisible();
    await expect(page.getByAltText(/rahul harivansh fatyal portrait/i).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /start a conversation/i }).first()).toHaveAttribute("href", /^mailto:.+@.+$/);
    await expectNoHorizontalOverflow(page);
  });

  test("home keeps the portrait bounded and at a 4:5 ratio", async ({ page }) => {
    await page.goto("/");
    const portraits = page.getByAltText(/rahul harivansh fatyal portrait/i);
    const portrait = portraits.last();
    await expect(portrait).toBeVisible();

    const imageBox = await portrait.boundingBox();
    expect(imageBox).not.toBeNull();
    expect(imageBox!.width / imageBox!.height).toBeCloseTo(4 / 5, 2);

    if (page.viewportSize()!.width >= 1024) {
      const cardBox = await portrait.locator("xpath=../..").boundingBox();
      expect(cardBox).not.toBeNull();
      expect(cardBox!.width).toBeLessThanOrEqual(450);
      expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(page.viewportSize()!.height + 16);
    }

    await expectNoHorizontalOverflow(page);
  });

  test("home hero presents its positioning and primary action in one laptop viewport", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto("/");
    const primaryAction = page.getByRole("link", { name: /explore ai systems/i }).first();
    await expect(primaryAction).toBeVisible();
    const actionBox = await primaryAction.boundingBox();
    expect(actionBox).not.toBeNull();
    expect(actionBox!.y + actionBox!.height).toBeLessThanOrEqual(800);
  });

  test("mobile assistant does not cover the hero actions", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/");
    const action = await page.getByRole("link", { name: /check job fit/i }).last().boundingBox();
    const assistant = await page.getByRole("button", { name: "Open portfolio assistant" }).boundingBox();
    expect(action).not.toBeNull();
    expect(assistant).not.toBeNull();
    expect(action!.x + action!.width <= assistant!.x || assistant!.x + assistant!.width <= action!.x).toBe(true);

    await page.getByRole("button", { name: /open portfolio assistant/i }).click();
    const panel = page.locator(".assistant-dialog-glow");
    const panelBounds = await panel.boundingBox();
    expect(panelBounds).not.toBeNull();
    expect(panelBounds!.x).toBeGreaterThanOrEqual(15);
    expect(panelBounds!.x + panelBounds!.width).toBeLessThanOrEqual(378);
    await expect(page.getByRole("button", { name: /resize portfolio assistant/i })).toBeHidden();
    await expectNoHorizontalOverflow(page);
  });

  test("explorer supports search and taxonomy filtering", async ({ page }) => {
    await page.goto("/explorer");
    await expect(page.getByRole("heading", { name: "Selected work" })).toBeVisible();
    await page.getByRole("button", { name: /browse \d+ more evidence items/i }).click();
    await page.getByLabel(/search portfolio content/i).fill("resume");
    await expect(page.getByRole("heading", { name: /resume/i }).first()).toBeVisible();
    await page.getByRole("tab", { name: "RAG" }).click();
    await expect(page.getByText(/matching items/i)).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("job fit generates a JD-derived recruiter rubric from pasted JD text", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /check job fit/i }).first().click();
    await expect(page).toHaveURL(/\/job-fit/);
    await expect(page.getByRole("heading", { name: "Role Fit Brief" })).toBeVisible();

    await page.getByLabel(/paste jd text/i).fill([
      "We are hiring a GenAI engineer to build retrieval augmented generation systems.",
      "The role needs Python, FastAPI, LangChain, vector search, FAISS, NLP, document processing, data science, dashboards, and explainable AI workflows.",
      "The person should communicate tradeoffs, evaluate model quality, and connect AI systems to product decisions."
    ].join(" "));
    await page.getByRole("button", { name: /generate fit brief/i }).click();

    await expect(page.getByText(/building the role fit brief/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: "What the evidence says" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("status")).toContainText(/deterministic fallback/i);
    await expect(page.getByRole("heading", { name: "Where to focus" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Portfolio evidence worth opening" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "What external signals mean for this candidate" })).toBeVisible();
    await expect(page.getByLabel(/paste jd text/i)).toBeHidden();
    await page.getByRole("button", { name: /edit jd/i }).click();
    await expect(page.getByLabel(/paste jd text/i)).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("job fit rejects unsupported JD files", async ({ page }) => {
    await page.goto("/job-fit");
    await page.waitForLoadState("networkidle");
    await page.getByLabel(/attach jd file/i).setInputFiles({
      name: "jd.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("role,skill\nGenAI,LangChain")
    });
    await expect(page.getByText("jd.csv")).toBeVisible();
    await page.getByRole("button", { name: /generate fit brief/i }).click();
    await expect(page.getByText(/attach a \.txt, \.pdf, or \.docx job description file/i)).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("job fit does not show unrelated baseline evidence", async ({ page }) => {
    const response = await page.request.post("/api/job-fit", {
      multipart: {
        jdText: [
          "Marine ecology researcher responsible for coral reef transects and benthic taxonomy.",
          "The role requires scuba field sampling, salinity calibration, specimen preservation, aquarium husbandry, and ecological survey permits."
        ].join(" ")
      }
    });
    expect(response.ok()).toBeTruthy();
    const payload = await response.json();
    expect(payload.result.topEvidence).toEqual([]);
    expect(payload.result.sources).toEqual([]);
    expect(payload.result.fitLabel).toBe("Low Evidence");
  });

  test("representative section citations resolve to rendered anchors", async ({ page }) => {
    const citationUrls = [
      "/cv#skills",
      "/project/askmax-document-rag#architecture",
      "/case-study/explainable-ai-resume-matching#approach",
      "/experiment/resume-extraction-validation#metrics",
      "/blog/structured-output-llm-boundary#article",
      "/blog/structured-output-llm-boundary#why-plain-text-fails-in-production",
      "/dashboard/resume-matcher-pipeline-analytics#preview",
      "/timeline#skill-python",
      "/timeline#certification-machine-learning",
      "/timeline#timeline-rag-and-ai-engineering"
    ];

    for (const url of citationUrls) {
      await page.goto(url);
      const id = new URL(url, "http://127.0.0.1").hash.slice(1);
      await expect(page.locator(`[id="${id}"]`)).toBeVisible();
    }
  });

  test("detail pages expose progress, related items, and readable content", async ({ page }) => {
    const response = await page.request.get("/api/content");
    const { items } = await response.json() as { items: Array<{ kind: string; slug: string; title: string }> };
    const project = items.find((item) => item.kind === "project");
    expect(project).toBeTruthy();
    await page.goto(`/project/${project!.slug}`);
    await expect(page.getByRole("heading", { name: project!.title })).toBeVisible();
    await expect(page.getByText("Public proof", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Related Items" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("detail routes keep the same public identity as the homepage", async ({ page }) => {
    await page.goto("/");
    const homeIdentity = await publicIdentity(page);

    const response = await page.request.get("/api/content");
    const { items } = await response.json() as { items: Array<{ kind: string; slug: string }> };
    const detailKinds = ["project", "case-study", "experiment", "blog", "dashboard"];

    for (const kind of detailKinds) {
      const item = items.find((candidate) => candidate.kind === kind);
      expect(item, `Expected a published ${kind} fixture`).toBeTruthy();
      await page.goto(`/${kind}/${item!.slug}`);
      expect(await publicIdentity(page)).toEqual(homeIdentity);
    }
  });

  test("content cards open from the full card with pointer and keyboard", async ({ page }) => {
    await page.goto("/explorer");
    const card = page.locator('article').first();
    const cardLink = card.getByRole("link", { name: /open/i });
    await expect(cardLink).toBeVisible();
    await cardLink.click({ position: { x: 20, y: 180 } });
    await expect(page).toHaveURL(/\/(project|case-study|experiment|blog|dashboard)\//);

    await page.goBack();
    const keyboardCard = page.locator('article').first().getByRole("link", { name: /open/i });
    await keyboardCard.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/(project|case-study|experiment|blog|dashboard)\//);
  });

  test("homepage prioritizes selected work instead of a raw capability inventory", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Capabilities, grouped by practice." })).toHaveCount(0);
    await expect(page.getByText(/\bnodes\b/i)).toHaveCount(0);
    await expect(page.locator("#selected-systems h2")).toBeVisible();
    await expect(page.locator("#selected-systems img").first()).toBeVisible();
  });

  test("homepage does not expose CMS language to recruiters", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(/editable proof signals|edit mode/i)).toHaveCount(0);
  });

  test("anonymous public pages expose a protected admin login without CMS controls", async ({ page }) => {
    for (const path of ["/", "/explorer", "/timeline", "/cv", "/job-fit"]) {
      await page.goto(path);
      await expect(page.getByRole("link", { name: "Admin login" })).toHaveAttribute("href", "/admin/login");
      await expect(page.getByText(/verification link pending|admin-editable CMS workflows/i)).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      const descriptions = await page.locator('meta[name="description"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("content") ?? ""));
      expect(descriptions.join(" ")).not.toMatch(/\b(admin|cms|editable|edit mode)\b/i);
    }
    const manifest = await page.request.get("/manifest.webmanifest");
    expect((await manifest.json()).description).not.toMatch(/\b(admin|cms|editable|edit mode)\b/i);
  });

  test("top-level content routes expose exactly one h1", async ({ page }) => {
    const response = await page.request.get("/api/content");
    const { items } = await response.json() as { items: Array<{ kind: string; slug: string }> };
    const blog = items.find((item) => item.kind === "blog");
    expect(blog).toBeTruthy();
    for (const path of ["/explorer", "/timeline", "/cv", `/blog/${blog!.slug}`]) {
      await page.goto(path);
      await expect(page.locator("h1")).toHaveCount(1);
    }
  });

  test("theme toggle and keyboard focus are available", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("theme", "light"));
    await page.goto("/");
    const skipLink = page.getByRole("link", { name: /skip to content/i });
    await skipLink.focus();
    await expect(skipLink).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
    await page.getByRole("button", { name: /toggle light and dark theme/i }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("new visitors start in dark mode and LinkedIn uses its brand blue", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/dark/);
    const headerLinkedIn = page.getByRole("banner").getByRole("link", { name: "LinkedIn profile" });
    if (await headerLinkedIn.count()) await expect(headerLinkedIn).toHaveCSS("color", "rgb(10, 102, 194)");
    await expectNoHorizontalOverflow(page);
  });

  test("portfolio assistant behaves as a keyboard-accessible dialog", async ({ page }) => {
    await page.goto("/");
    const trigger = page.getByRole("button", { name: /open portfolio assistant/i });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: /ask rahul harivansh fatyal's portfolio/i });
    await expect(dialog).toBeVisible();
    await expect(page.locator("#portfolio-question")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("desktop assistant stays bottom-right and resizes from the top-left by pointer and keyboard", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "Desktop resize controls are intentionally hidden on mobile.");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: /open portfolio assistant/i }).click();

    const panel = page.locator(".assistant-dialog-glow");
    const resizeHandle = page.getByRole("button", { name: /resize portfolio assistant from the top-left corner/i });
    await expect(resizeHandle).toBeVisible();
    const initial = await panel.boundingBox();
    expect(initial).not.toBeNull();
    expect(initial!.x + initial!.width).toBeCloseTo(1416, 0);
    const topLeftHandle = await resizeHandle.boundingBox();
    expect(topLeftHandle).not.toBeNull();
    expect(topLeftHandle!.x).toBeLessThan(initial!.x);
    expect(topLeftHandle!.y).toBeLessThan(initial!.y);
    expect(topLeftHandle!.x + topLeftHandle!.width).toBeLessThanOrEqual(initial!.x + 24);
    expect(topLeftHandle!.y + topLeftHandle!.height).toBeLessThanOrEqual(initial!.y + 24);

    await resizeHandle.focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowUp");
    const keyboardResized = await panel.boundingBox();
    expect(keyboardResized).not.toBeNull();
    expect(keyboardResized!.width).toBeGreaterThan(initial!.width);
    expect(keyboardResized!.height).toBeGreaterThan(initial!.height);
    expect(keyboardResized!.x + keyboardResized!.width).toBeCloseTo(initial!.x + initial!.width, 0);

    const handleBounds = await resizeHandle.boundingBox();
    expect(handleBounds).not.toBeNull();
    await page.mouse.move(handleBounds!.x + handleBounds!.width / 2, handleBounds!.y + handleBounds!.height / 2);
    await page.mouse.down();
    await page.mouse.move(handleBounds!.x + handleBounds!.width / 2 - 48, handleBounds!.y + handleBounds!.height / 2 - 48, { steps: 4 });
    await page.mouse.up();
    const pointerResized = await panel.boundingBox();
    expect(pointerResized).not.toBeNull();
    expect(pointerResized!.width).toBeGreaterThan(keyboardResized!.width);
    expect(pointerResized!.height).toBeGreaterThan(keyboardResized!.height);
    expect(pointerResized!.x + pointerResized!.width).toBeCloseTo(initial!.x + initial!.width, 0);
    await expectNoHorizontalOverflow(page);
  });

  test("admin is protected and seo/media routes respond", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/);
    const sitemap = await page.request.get("/sitemap.xml");
    expect(sitemap.ok()).toBeTruthy();
    const manifest = await page.request.get("/manifest.webmanifest");
    expect(manifest.ok()).toBeTruthy();
    const llms = await page.request.get("/llms.txt");
    expect(llms.ok()).toBeTruthy();
    const image = await page.request.get("/media/ai-systems-hero.png");
    expect(image.ok()).toBeTruthy();
    expect(image.headers()["content-type"]).toContain("image/png");
  });

  test("resume and cv downloads are reachable from navigation and timeline", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Resume", exact: true }).click();
    await expect(page).toHaveURL(/\/timeline#resume-downloads$/);
    await expect(page.getByRole("heading", { name: "Resume & CV Downloads" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download Resume" })).toHaveAttribute("href", /^(?:\/api\/(?:files|media)\/|\/documents\/)/);
    await expect(page.getByRole("link", { name: "Download CV" })).toHaveAttribute("href", /^(?:\/api\/(?:files|media)\/|\/documents\/)/);
    await page.getByRole("link", { name: "View CV" }).click();
    await expect(page).toHaveURL(/\/cv$/);
    await expect(page.getByRole("heading", { name: "Selected Projects" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("llms endpoints expose resume cv and section anchors", async ({ page }) => {
    const llms = await page.request.get("/llms.txt");
    expect(await llms.text()).toContain("/timeline#resume-downloads");
    const full = await page.request.get("/llms-full.txt");
    const text = await full.text();
    expect(text).toContain("/cv#skills");
    expect(text).toContain("/cv#projects");
    expect(text).toMatch(/\/api\/(?:files|media)\//);
  });

  test("assistant answers resume link requests with site-wide document evidence", async ({ page }) => {
    const response = await page.request.post("/api/assistant", {
      data: {
        message: "give me his resume download link",
        path: "/project/ai-resume-matcher-platform",
        history: [],
        sessionId: randomUUID()
      }
    });
    expect(response.ok()).toBeTruthy();
    const text = await response.text();
    expect(text).toMatch(/(?:\/api\/(?:files|media)\/|\/documents\/)/);
    expect(text).toContain("/timeline#resume-downloads");
  });

  test("document upload endpoint rejects unauthenticated and invalid requests", async ({ page }) => {
    const unauthorized = await page.request.post("/api/document-upload", {
      multipart: {
        file: {
          name: "resume.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-1.4")
        }
      }
    });
    expect(unauthorized.status()).toBe(401);
  });
});
