import { expect, request, test, type BrowserContext } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { randomUUID } from "node:crypto";

const authSecret = "playwright-local-verification-secret";

function projectPayload(slug: string, title = "Temporary CMS verification project") {
  return {
    kind: "project",
    title,
    slug,
    tags: ["verification"],
    subtitle: "Temporary record used to verify the owner CMS workflow.",
    summary: "This temporary record verifies create, edit, conflict, and delete behavior.",
    description: "Temporary verification content. It is removed before this test finishes.",
    status: "ACTIVE",
    techStack: ["Playwright"],
    businessImpact: "Confirms database writes are reversible and duplicate slugs are protected.",
    githubUrl: "",
    demoUrl: "",
    featured: false,
    imageUrl: "",
    startDate: "",
    endDate: "",
    metrics: [],
    architectureCanvas: { layers: [], principles: [], riskControls: [] },
  };
}

function portfolioSafetyResult() {
  return {
    draft: {
      kind: "project",
      title: "Retrieval workflow for support operations",
      subtitle: "Grounded guidance for support operators",
      summary: "Built a retrieval-assisted workflow that turns incoming support context into structured, reviewable guidance.",
      description: "## Problem\n\nSupport operators needed relevant prior context.\n\n## Approach\n\nThe workflow retrieves source-backed guidance and keeps a human review step before a response is used.",
      businessImpact: "Operators can inspect grounded guidance before responding, reducing unsupported answers in the described workflow.",
      techStack: ["TypeScript", "PostgreSQL"],
      metrics: [{ label: "Verified sources", value: "24 sources" }],
      architectureCanvas: {
        layers: ["Source intake", "Retrieval", "Operator review"],
        principles: ["Ground responses in evidence"],
        riskControls: ["Require human review before sending"],
      },
      tags: ["RAG", "Python", "Workflow design"],
      reviewNotes: ["Confirm the source count and outcome before publishing."],
    },
    provider: "GEMINI",
    model: "test-model",
    findings: [{ type: "redacted", label: "owner-marked term: Acme Labs" }],
    requiresOwnerReview: true,
  };
}

async function authenticate(context: BrowserContext, role: string) {
  const token = await encode({
    secret: authSecret,
    maxAge: 60 * 60,
    token: {
      sub: "playwright-user",
      email: "portfolio-test@example.invalid",
      name: "Portfolio test user",
      role,
    },
  });
  await context.addCookies([
    {
      name: "next-auth.session-token",
      value: token,
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}

test("an authenticated non-admin cannot open or mutate the CMS", async ({ context, page }) => {
  await authenticate(context, "MEMBER");

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto("/admin/journey");
  await expect(page).toHaveURL(/\/admin\/login/);

  const response = await page.request.delete("/api/content", {
    data: { kind: "project", id: "record-that-must-not-be-read" },
  });
  expect(response.status()).toBe(403);
  expect(await response.json()).toEqual({ error: "Forbidden" });

  const deniedWrites = await Promise.all([
    page.request.post("/api/content", { data: {} }),
    page.request.post("/api/media", { multipart: {} }),
    page.request.delete("/api/files/record-that-must-not-be-deleted"),
    page.request.post("/api/document-upload", { multipart: {} }),
    page.request.post("/api/admin/job-fit-settings", { data: {} }),
    page.request.post("/api/admin/timeline/reorder", { data: { ids: ["timeline-id"] } }),
    page.request.post("/api/admin/portfolio-safety", { multipart: { kind: "project", sourceText: "This source should never reach a provider without an authenticated administrator session because it contains private working notes." } }),
    page.request.post("/api/admin/ai-providers", {
      data: { action: "add-key", provider: "GEMINI", label: "Denied", key: "fake-denied-key" },
    }),
  ]);
  for (const denied of deniedWrites) {
    expect(denied.status()).toBe(403);
    expect(await denied.json()).toEqual({ error: "Forbidden" });
  }
});

test("timeline reorder rejects duplicate record IDs", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  const response = await page.request.post("/api/admin/timeline/reorder", { data: { ids: ["same-id", "same-id"] } });
  expect(response.status()).toBe(400);
  expect(await response.json()).toMatchObject({ error: "Invalid timeline order." });
});

test("an administrator can open the Journey editor", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  await page.goto("/admin/new-project?kind=timeline&record=new");
  await expect(page).toHaveURL(/\/admin\/journey\?record=new$/);
  await expect(page.getByRole("heading", { name: "Journey timeline editor" })).toBeVisible();
});

test("admin can edit a skill in the focused editor and see it on Journey", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  const marker = randomUUID();
  const name = `Verification skill ${marker}`;
  let id = "";

  try {
    const create = await page.request.post("/api/content", {
      data: { kind: "skill", name, category: `Verification ${marker}`, level: null, weight: null },
    });
    expect(create.status()).toBe(201);
    id = (await create.json()).item.id;

    await page.goto(`/admin/new-project?kind=skill&record=${id}`);
    await expect(page).toHaveURL(new RegExp(`/admin/skills\\?record=${id}$`));
    await expect(page.getByLabel("Name")).toHaveValue(name);
    await expect(page.getByLabel("Level")).toHaveValue("");
    await expect(page.getByLabel("AI priority")).toHaveValue("");
    await page.getByLabel("Category").fill(`Updated ${marker}`);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await expect(page.getByLabel("Level")).toHaveValue("");

    await page.goto("/timeline#skills");
    await expect(page.getByText(`Updated ${marker}`, { exact: true })).toBeVisible();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  } finally {
    if (id) {
      const cleanup = await page.request.delete("/api/content", { data: { kind: "skill", id } });
      expect(cleanup.status()).toBe(201);
    }
  }
});

test("Add skill takes keyboard focus to the new form on mobile", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/skills");
  await page.getByRole("button", { name: "Add skill" }).click();
  const name = page.getByLabel("Name");
  await expect(name).toBeFocused();
  const box = await name.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);
});

test("admin can edit and reorder Journey entries from the focused editor", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  const firstTitle = `Journey first ${randomUUID()}`;
  const secondTitle = `Journey second ${randomUUID()}`;
  const ids: string[] = [];

  try {
    for (const [title, sortOrder] of [[firstTitle, 2_147_483_647], [secondTitle, 2_147_483_646]] as const) {
      const response = await page.request.post("/api/content", {
        data: {
          kind: "timeline",
          title,
          period: "2027",
          description: "A temporary entry for testing the Journey editor and public ordering.",
          signal: "Planned",
          sortOrder,
        },
      });
      expect(response.status()).toBe(201);
      ids.push((await response.json()).item.id);
    }

    const incomplete = await page.request.post("/api/admin/timeline/reorder", { data: { ids: [ids[0]] } });
    expect(incomplete.status()).toBe(409);

    await page.goto("/admin/journey");
    await expect(page.getByRole("heading", { name: "Journey timeline editor" })).toBeVisible();

    const firstRow = page.locator(`[data-entry-id="${ids[0]}"]`);
    await expect(firstRow).toBeVisible();
    await firstRow.getByRole("button", { name: `Move ${firstTitle} later` }).click();
    await page.getByLabel("Year or period").fill("Summer 2027");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();

    await page.reload();
    await expect(page.locator("[data-entry-id]").nth(0)).toHaveAttribute("data-entry-id", ids[1]);
    await expect(page.locator("[data-entry-id]").nth(1)).toHaveAttribute("data-entry-id", ids[0]);
    await page.locator(`[data-entry-id="${ids[0]}"] button[aria-pressed]`).click();
    await expect(page.getByLabel("Year or period")).toHaveValue("Summer 2027");

    await page.goto("/timeline");
    const renderedTitles = await page.locator("article").allTextContents();
    expect(renderedTitles.findIndex((value) => value.includes(secondTitle))).toBeLessThan(renderedTitles.findIndex((value) => value.includes(firstTitle)));
  } finally {
    for (const id of ids) {
      const cleanup = await page.request.delete("/api/content", { data: { kind: "timeline", id } });
      expect(cleanup.status()).toBe(201);
    }
  }
});

test("future Journey entries are visibly planned and honor reduced motion", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  const title = `Future plan ${randomUUID()}`;
  let id = "";

  try {
    const create = await page.request.post("/api/content", {
      data: {
        kind: "timeline",
        title,
        period: "2099",
        description: "A locally seeded future timeline entry for the Journey presentation check.",
        signal: "Exploration",
        sortOrder: 2_147_483_647,
      },
    });
    const created = await create.json();
    id = created.item?.id ?? "";
    expect(create.status()).toBe(201);
    expect(id).toBeTruthy();

    await page.goto("/timeline");
    const futureCard = page.locator("article").filter({ hasText: title });
    await expect(futureCard).toHaveClass(/timeline-future-glow/);
    await expect(futureCard).toHaveClass(/timeline-future-card/);
    await expect(futureCard.locator(".timeline-future-planned")).toHaveText("Planned");
    await expect(futureCard.locator("time")).toHaveAttribute("datetime", "2099");
    await expect(futureCard.locator("time")).toHaveText("2099");
    const currentCard = page.locator("article").filter({ hasNot: page.locator("time") }).first();
    await expect(currentCard).not.toHaveClass(/timeline-future-glow/);
    expect(await futureCard.evaluate((element) => getComputedStyle(element).animationName)).toBe("timeline-future-card-glow");
    const boxShadow = await futureCard.evaluate((element) => getComputedStyle(element).boxShadow);
    const firstInsetShadow = boxShadow.indexOf("inset");
    expect(firstInsetShadow).toBeGreaterThan(0);
    expect(boxShadow.match(/\binset\b/g)).toHaveLength(2);

    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await futureCard.evaluate((element) => getComputedStyle(element).animationName)).toBe("none");
    const reducedMotionShadow = await futureCard.evaluate((element) => getComputedStyle(element).boxShadow);
    expect(reducedMotionShadow.indexOf("inset")).toBeGreaterThan(0);
    expect(reducedMotionShadow.match(/\binset\b/g)).toHaveLength(2);
    await expect(futureCard.locator(".timeline-future-planned")).toBeVisible();
  } finally {
    if (id) {
      const cleanup = await page.request.delete("/api/content", { data: { kind: "timeline", id } });
      expect(cleanup.status()).toBe(201);
    }
  }
});

test("database fallback files follow content visibility and revalidate public caches", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  const anonymous = await request.newContext({ baseURL: "http://127.0.0.1:3100" });
  const upload = await page.request.post("/api/media", {
    multipart: { file: { name: "access-check.jpg", mimeType: "image/jpeg", buffer: Buffer.from("temporary access check") }, folder: "supporting" },
  });
  expect(upload.status()).toBe(201);
  const mediaUrl = (await upload.json()).url as string;
  const slug = `media-access-${randomUUID()}`;
  let projectId: string | undefined;

  try {
    const privateResponse = await anonymous.get(mediaUrl);
    expect(privateResponse.status()).toBe(404);
    expect(privateResponse.headers()["cache-control"]).toBe("private, no-store");

    const adminResponse = await page.request.get(mediaUrl);
    expect(adminResponse.status()).toBe(200);
    expect(adminResponse.headers()["cache-control"]).toBe("private, no-store");
    expect(adminResponse.headers().etag).toBeUndefined();

    const create = await page.request.post("/api/content", {
      data: { ...projectPayload(slug), imageUrl: mediaUrl },
    });
    expect(create.status()).toBe(201);
    projectId = (await create.json()).item.id as string;

    const publicResponse = await anonymous.get(mediaUrl);
    expect(publicResponse.status()).toBe(200);
    expect(publicResponse.headers()["cache-control"]).toBe("private, max-age=0, must-revalidate");
    const etag = publicResponse.headers().etag;
    expect(etag).toBeTruthy();
    const revalidated = await anonymous.get(mediaUrl, { headers: { "if-none-match": etag! } });
    expect(revalidated.status()).toBe(304);

    const unpublish = await page.request.post("/api/content", {
      data: { ...projectPayload(slug), id: projectId, visibility: "DRAFT", imageUrl: mediaUrl },
    });
    expect(unpublish.status()).toBe(201);
    const hiddenAgain = await anonymous.get(mediaUrl);
    expect(hiddenAgain.status()).toBe(404);
    expect(hiddenAgain.headers()["cache-control"]).toBe("private, no-store");
  } finally {
    if (projectId) await page.request.delete("/api/content", { data: { kind: "project", id: projectId } });
    await page.request.delete(mediaUrl);
    await anonymous.dispose();
  }
});

test("an admin can create and manually apply a publish-safety draft without saving it", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  await page.route("**/api/admin/portfolio-safety", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(portfolioSafetyResult()),
    });
  });

  await page.goto("/admin/new-project?kind=project&record=new");
  await page.getByLabel("Editable area").selectOption("project");
  await expect(page.getByRole("heading", { name: "Turn private working notes into a public portfolio draft" })).toBeVisible();
  await page.getByLabel("Paste working notes").fill("At Acme Labs, I built a retrieval workflow for internal support requests. It used company knowledge and ticket history to prepare grounded suggestions for operators, with a human review step before anything was sent.");
  await page.getByLabel("Organization/client/product terms to remove").fill("Acme Labs");
  await page.getByRole("checkbox", { name: /I have removed material/ }).check();
  await page.getByText("Use an image URL instead").click();
  const imageUrl = page.locator('input[placeholder="https://... or /api/files/..."]');
  await imageUrl.fill("/api/files/owner-selected-image");
  await page.getByRole("button", { name: "Create safe draft" }).click();
  await expect(page.getByText("Complete draft ready. Review it before applying or saving.")).toBeVisible();
  await expect(page.getByText("Architecture", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Use this draft in the editor" }).click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Retrieval workflow for support operations");
  await expect(page.getByLabel("Subtitle")).toHaveValue("Grounded guidance for support operators");
  const markdownEditors = page.locator(".markdown-editor textarea");
  await expect(markdownEditors.nth(0)).toHaveValue(/Built a retrieval-assisted workflow/);
  await expect(markdownEditors.nth(1)).toHaveValue(/Support operators needed relevant prior context/);
  await expect(markdownEditors.nth(2)).toHaveValue(/Operators can inspect grounded guidance/);
  await expect(page.getByLabel("Tech stack, comma separated")).toHaveValue("TypeScript, PostgreSQL");
  await expect(page.getByLabel("Tags, comma separated")).toHaveValue("RAG, Python, Workflow design");
  await expect(page.getByLabel("Label").first()).toHaveValue("Verified sources");
  await expect(page.getByLabel("Value").first()).toHaveValue("24 sources");
  await expect(page.getByRole("textbox", { name: "System layers item 1" })).toHaveValue("Source intake");
  await expect(page.getByRole("textbox", { name: "Design principles item 1" })).toHaveValue("Ground responses in evidence");
  await expect(page.getByRole("textbox", { name: "Risk controls item 1" })).toHaveValue("Require human review before sending");
  await expect(imageUrl).toHaveValue("/api/files/owner-selected-image");
  await expect(page.getByText("Safety-reviewed draft applied.")).toBeVisible();
});

test("an admin can refine existing Markdown text without auto-saving it", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  let contentWrites = 0;
  await page.route("**/api/admin/portfolio-safety", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ text: "A clearer, concise summary with the original facts preserved." }) });
  });
  await page.route("**/api/content", async (route) => {
    if (route.request().method() === "POST") contentWrites += 1;
    await route.continue();
  });
  await page.goto("/admin/new-project?kind=project&record=new");
  const summary = page.locator(".markdown-editor textarea").first();
  await summary.fill("Built a retrieval workflow that surfaces useful prior resolutions for support teams.");
  await expect(summary).toHaveValue("Built a retrieval workflow that surfaces useful prior resolutions for support teams.");
  await page.getByRole("button", { name: "Refine Summary with AI" }).click();
  await expect(summary).toHaveValue("A clearer, concise summary with the original facts preserved.");
  await expect(page.getByRole("button", { name: "Save editable content" })).toBeVisible();
  expect(contentWrites).toBe(0);
});

test("provider reorder reports a partial failure and reloads persisted order", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  let postCount = 0;
  const providers = ["GEMINI", "OPENAI", "ANTHROPIC", "XAI"].map((provider, priority) => ({
    provider, enabled: priority < 2, priority, selectedModel: "model", maxOutputTokens: 1000, dailyRequestLimit: 100,
    keys: [],
  }));
  await page.route("**/api/admin/ai-providers", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { providers } });
    postCount += 1;
    return route.fulfill({ status: 500, json: { error: "Temporary save failure" } });
  });
  await page.goto("/admin");
  await page.getByText("AI, media storage, and reliability").click();
  await page.getByRole("button", { name: "Make primary" }).first().click();
  await expect(page.getByText("Provider order could not be fully saved. Current settings were reloaded; try again.")).toBeVisible();
  expect(postCount).toBe(1);
});

test("provider reorder does not claim recovery when the reload also fails", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  let getCount = 0;
  await page.route("**/api/admin/ai-providers", async (route) => {
    if (route.request().method() === "GET") {
      getCount += 1;
      return getCount === 1
        ? route.fulfill({ json: { providers: ["GEMINI", "OPENAI", "ANTHROPIC", "XAI"].map((provider, priority) => ({ provider, enabled: priority < 2, priority, selectedModel: "model", maxOutputTokens: 1000, dailyRequestLimit: 100, keys: [] })) } })
        : route.fulfill({ status: 503, json: { error: "Reload unavailable" } });
    }
    return route.fulfill({ status: 500, json: { error: "Save unavailable" } });
  });
  await page.goto("/admin");
  await page.getByText("AI, media storage, and reliability").click();
  await page.getByRole("button", { name: "Make primary" }).first().click();
  await expect(page.getByText("Provider order could not be fully saved, and current settings could not be reloaded. Refresh before trying again.")).toBeVisible();
});

test("an admin can refine blog article text in place", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  await page.route("**/api/admin/portfolio-safety", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ text: "A concise blog section with the original Markdown structure." }) });
  });
  await page.goto("/admin/new-project?kind=blog&record=new");
  const article = page.locator(".markdown-editor textarea").first();
  await article.fill("## A heading\n\nA paragraph that explains the original point.");
  await page.getByRole("button", { name: "Refine Content with AI" }).click();
  await expect(article).toHaveValue("A concise blog section with the original Markdown structure.");
});

test("an admin sees and can retry the disabled generating state", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/admin/portfolio-safety", async (route) => {
    await held;
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(portfolioSafetyResult()) });
  });

  await page.goto("/admin/new-project?kind=project&record=new");
  await page.getByLabel("Paste working notes").fill("A sufficiently detailed technical description of a retrieval system, its components, evidence boundaries, and operator review workflow.");
  await page.getByLabel("Organization/client/product terms to remove").fill("Acme Labs");
  await page.getByRole("checkbox", { name: /I have removed material/ }).check();
  await page.getByRole("button", { name: "Create safe draft" }).click();

  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.getByRole("status").filter({ hasText: "Draft is generating" })).toBeVisible();
    await expect(page.locator('fieldset[aria-busy="true"]')).toHaveCount(1);
    await expect(page.getByLabel("Paste working notes")).toBeDisabled();
    await expect(page.getByLabel("Organization/client/product terms to remove")).toBeDisabled();
    await expect(page.getByRole("checkbox", { name: /I have removed material/ })).toBeDisabled();
    await expect(page.locator('input[type="file"]').first()).toBeDisabled();
    await expect(page.getByRole("button", { name: "Save editable content" })).toHaveCount(0);
    await expect(page.locator(".animate-spin")).toBeVisible();
    await expect(page.locator(".animate-spin")).toHaveCSS("animation-name", "none");
  } finally {
    release();
  }

  await expect(page.getByText("Complete draft ready. Review it before applying or saving.")).toBeVisible();
  await expect(page.getByLabel("Paste working notes")).toBeEnabled();
});

test("an admin is warned before losing an unapplied or unsaved draft", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  await page.route("**/api/admin/portfolio-safety", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(portfolioSafetyResult()) });
  });
  await page.route("**/api/content", async (route) => {
    if (route.request().method() === "POST") {
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ item: { id: "mock-project" } }) });
      return;
    }
    await route.continue();
  });

  await page.goto("/admin/new-project?kind=project&record=new");
  await page.getByLabel("Paste working notes").fill("A sufficiently detailed technical description of a retrieval system and its operator review workflow.");
  await page.getByLabel("Organization/client/product terms to remove").fill("Acme Labs");
  await page.getByRole("checkbox", { name: /I have removed material/ }).check();
  await page.getByRole("button", { name: "Create safe draft" }).click();
  await expect(page.getByText("Complete draft ready. Review it before applying or saving.")).toBeVisible();

  let message = "";
  page.once("dialog", async (dialog) => { message = dialog.message(); await dialog.dismiss(); });
  await page.getByLabel("Editable area").selectOption("blog");
  await expect(page).toHaveURL(/\/admin\/new-project/);
  expect(message).toMatch(/unsaved/i);
  await expect(page.getByLabel("Editable area")).toHaveValue("project");
  await expect(page.getByRole("button", { name: "Use this draft in the editor" })).toBeVisible();

  await page.getByRole("button", { name: "Use this draft in the editor" }).click();
  page.once("dialog", async (dialog) => { message = dialog.message(); await dialog.dismiss(); });
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/admin\/new-project/);
  expect(message).toMatch(/unsaved/i);
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Retrieval workflow for support operations");

  await page.getByRole("button", { name: "Save editable content" }).click();
  await expect(page.getByText("Saved and published.")).toBeVisible();
  let promptedAfterSave = false;
  page.once("dialog", async (dialog) => { promptedAfterSave = true; await dialog.dismiss(); });
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(promptedAfterSave).toBe(false);
});

test("an admin can apply complete case study, experiment, blog, and dashboard drafts", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  const drafts = {
    "case-study": { kind: "case-study", title: "Support workflow case study", summary: "A case study of improving how support operators find and review relevant guidance.", problem: "Operators lacked a reliable way to find relevant prior resolutions.", context: "The team used existing support records and knowledge sources.", approach: "A retrieval flow assembled matching context for a human reviewer.", businessValue: "The workflow made suggested responses easier to inspect before use.", tags: ["Retrieval"], reviewNotes: ["Confirm the outcome with the project owner."] },
    experiment: { kind: "experiment", title: "Retrieval quality experiment", summary: "An experiment testing whether retrieval can improve grounded support guidance.", hypothesis: "Providing relevant source context will make suggestions easier to verify.", method: "Compare retrieved context with the source material used by reviewers.", findings: "The available notes describe review but provide no measured results.", nextStep: "Measure relevance on an approved evaluation set.", metrics: [], tags: ["Evaluation"], reviewNotes: ["Add measured findings before publishing."] },
    blog: { kind: "blog", title: "Designing grounded support workflows", excerpt: "A practical look at retrieving evidence and keeping human review visible in AI support workflows.", content: "## Start with the source\n\nA grounded workflow retrieves material reviewers can inspect.\n\n## Keep review visible\n\nOperators should verify guidance before it is used.", seoTitle: "Grounded AI Support Workflow Design", seoSummary: "Learn how source retrieval and human review make AI support workflows easier to inspect.", tags: ["AI systems"], reviewNotes: ["Review the article for claims beyond the supplied notes."] },
    dashboard: { kind: "dashboard", title: "Support workflow dashboard", summary: "A dashboard for reviewing retrieval coverage and operator feedback across a support workflow.", tags: ["Analytics"], reviewNotes: ["Add an embed URL manually if one is available."] },
  } as const;
  let selectedKind: keyof typeof drafts = "case-study";
  await page.route("**/api/admin/portfolio-safety", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ draft: drafts[selectedKind], provider: "GEMINI", model: "test-model", findings: [], requiresOwnerReview: true }) });
  });
  page.on("dialog", (dialog) => dialog.accept());

  await page.goto("/admin/new-project?kind=project&record=new");
  for (const kind of Object.keys(drafts) as Array<keyof typeof drafts>) {
    selectedKind = kind;
    await page.getByLabel("Editable area").selectOption(kind);
    await page.getByLabel("Paste working notes").fill("Source notes describe the workflow, its intended users, approach, and evidence limits for a complete public draft.");
    await page.getByRole("checkbox", { name: /I have removed material/ }).check();
    await page.getByRole("button", { name: "Create safe draft" }).click();
    await expect(page.getByText("Complete draft ready. Review it before applying or saving.")).toBeVisible();
    await page.getByRole("button", { name: "Use this draft in the editor" }).click();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(drafts[kind].title);
    const markdownEditors = page.locator(".markdown-editor textarea");
    if (kind === "case-study") {
      await expect(markdownEditors.nth(0)).toHaveValue(drafts[kind].summary);
      await expect(markdownEditors.nth(4)).toHaveValue(drafts[kind].businessValue);
    } else if (kind === "experiment") {
      await expect(markdownEditors.nth(0)).toHaveValue(drafts[kind].summary);
      await expect(markdownEditors.nth(4)).toHaveValue(drafts[kind].nextStep);
    } else if (kind === "blog") {
      await expect(page.getByLabel("Excerpt")).toHaveValue(drafts[kind].excerpt);
      await expect(markdownEditors.nth(0)).toHaveValue(drafts[kind].content);
      await expect(page.getByLabel("SEO title")).toHaveValue(drafts[kind].seoTitle);
      await expect(page.getByLabel("SEO summary")).toHaveValue(drafts[kind].seoSummary);
    } else {
      await expect(markdownEditors.nth(0)).toHaveValue(drafts[kind].summary);
    }
  }
});

test("an admin can inspect a retained Job Fit JD and its saved assessment", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  await page.route("**/api/admin/job-fit-inquiries**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith("/inquiry-1")) {
      await route.fulfill({ contentType: "application/json", body: JSON.stringify({ inquiry: {
        id: "inquiry-1", jdText: "Senior Staff Engineer at Acme Labs. Build reliable TypeScript services.", fileName: "acme-jd.txt",
        coreResult: { summary: "Portfolio evidence supports the role.", scoring: { fitScore: 72, evidenceConfidence: 80, percentile: null }, research: { status: "complete", note: "Cited research completed.", citations: [{ title: "Acme careers", url: "https://example.com/careers" }] }, requirementEvidence: [{ requirement: "TypeScript", evidence: [{}] }] },
        events: [{ id: "event-1", stage: "research", status: "complete", detail: "Cited research completed." }], chats: [{ id: "chat-1", role: "user", content: "Which project should lead?" }],
      } }) });
      return;
    }
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ total: 1, completed: 1, inquiries: [{ id: "inquiry-1", company: "Acme Labs", role: "Senior Staff Engineer", location: "Remote", status: "COMPLETE", createdAt: "2026-09-08T00:00:00.000Z", publicApprovedAt: null }] }) });
  });

  await page.goto("/admin");
  await page.getByText("AI, media storage, and reliability", { exact: true }).click();
  await page.getByRole("button", { name: "View assessment" }).click();
  await expect(page.getByRole("heading", { name: "Review JD and output" })).toBeVisible();
  await expect(page.getByText("Senior Staff Engineer at Acme Labs. Build reliable TypeScript services.")).toBeVisible();
  await expect(page.getByText("Portfolio evidence supports the role.")).toBeVisible();
  await expect(page.getByText("Acme careers")).toBeVisible();
});

test("an admin can upload, preview, and remove an unused image", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  const uploaded = await page.request.post("/api/media", {
    multipart: {
      file: {
        name: "temporary-verification.png",
        mimeType: "image/png",
        buffer: Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfd00f0004010200fe0e5ac00000000049454e44ae426082", "hex"),
      },
      folder: "supporting",
    },
  });
  expect(uploaded.status()).toBe(201);
  const { url } = await uploaded.json() as { url: string };
  const preview = await page.request.get(url);
  expect(preview.status()).toBe(200);
  expect(preview.headers()["content-type"]).toBe("image/png");

  const deleted = await page.request.delete(url);
  expect(deleted.status()).toBe(200);
  expect((await page.request.get(url)).status()).toBe(404);
});

test("provider key administration never returns plaintext", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  const label = `Temporary key ${randomUUID()}`;
  const plaintext = `fake-provider-secret-${randomUUID()}`;
  let id: string | undefined;

  try {
    const added = await page.request.post("/api/admin/ai-providers", {
      data: { action: "add-key", provider: "GEMINI", label, key: plaintext },
    });
    expect(added.status()).toBe(201);
    const addedText = await added.text();
    expect(addedText).not.toContain(plaintext);
    const addedPayload = JSON.parse(addedText);
    const key = addedPayload.providers
      .flatMap((provider: { keys: Array<{ id: string; label: string }> }) => provider.keys)
      .find((item: { label: string }) => item.label === label);
    expect(key).toBeTruthy();
    id = key.id;

    const updated = await page.request.post("/api/admin/ai-providers", {
      data: { action: "update-key", id, enabled: false, priority: 7, label },
    });
    expect(updated.ok()).toBe(true);

    const state = await page.request.get("/api/admin/ai-providers");
    const stateText = await state.text();
    expect(stateText).not.toContain(plaintext);
    expect(stateText).not.toContain("encryptedValue");
    expect(stateText).not.toContain("authTag");
    const statePayload = JSON.parse(stateText);
    const stored = statePayload.providers
      .flatMap((provider: { keys: Array<{ id: string; label: string; enabled: boolean; priority: number }> }) => provider.keys)
      .find((item: { id: string }) => item.id === id);
    expect(stored).toMatchObject({ label, enabled: false, priority: 7 });
  } finally {
    if (id) {
      const revoked = await page.request.delete("/api/admin/ai-providers", { data: { id } });
      expect(revoked.ok()).toBe(true);
    }
  }
});

test("owner can manage provider keys and discover Gemini models in the admin UI", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  const label = `UI key ${randomUUID()}`;
  const plaintext = `fake-ui-provider-secret-${randomUUID()}`;

  await page.route("**/api/admin/ai-providers", async (route) => {
    const request = route.request();
    if (request.method() === "POST" && ["discover-models", "test-key"].includes(request.postDataJSON()?.action)) {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ models: [{ id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite" }], providers: [] }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto("/admin");
  await page.getByText("AI, media storage, and reliability", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Choose how your AI features should run" })).toBeVisible();
  const gemini = page.locator("article").filter({ hasText: "Gemini" }).first();
  await gemini.getByText("Model and usage controls").click();
  await gemini.getByRole("button", { name: "Refresh available models" }).click();
  await expect(page.getByLabel("Model for Gemini").locator('option[value="gemini-3.5-flash-lite"]')).toHaveCount(1);

  await gemini.getByRole("button", { name: "Add key" }).click();
  await page.getByLabel("Name this key").fill(label);
  await page.getByLabel("Paste API key").fill(plaintext);
  await page.getByRole("button", { name: "Save key" }).click();
  const keyRow = page.getByRole("group", { name: label });
  await expect(keyRow).toContainText(`••••${plaintext.slice(-4)}`);
  await keyRow.locator("details").evaluate((element) => { (element as HTMLDetailsElement).open = true; });
  await keyRow.getByRole("checkbox", { name: "Use this key" }).uncheck();
  await keyRow.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Key settings saved.")).toBeVisible();
  await keyRow.getByRole("button", { name: "Test key" }).click();
  await expect(page.getByText(`${label} generated a response successfully.`)).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await keyRow.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("group", { name: label })).toHaveCount(0);
});

test("an admin session can open the CMS", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What do you need to do?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Edit homepage" })).toBeVisible();
  await expect(page.getByText("Open a specific content area")).toBeVisible();
});

test("the CMS identifies Neon as the media store", async ({ context, page }, testInfo) => {
  await authenticate(context, "ADMIN");
  await page.goto("/admin");
  await page.getByText("AI, media storage, and reliability", { exact: true }).click();
  await expect(page.getByText("Portfolio media uploads are stored in Neon with the rest of the application data.")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("neon-media-storage.png"), fullPage: true });
});

test("CMS failures do not expose database exception details", async ({ context, page }) => {
  await authenticate(context, "ADMIN");

  const response = await page.request.delete("/api/content", {
    data: { kind: "project", id: "record-that-does-not-exist" },
  });
  expect(response.status()).toBe(500);
  const payload = await response.json();
  expect(payload.message).toBe("The server could not delete the content.");
  expect(payload.requestId).toMatch(/^[0-9a-f-]{36}$/);
});

test("CMS create cannot overwrite an existing slug and supports edit and delete", async ({ context, page }) => {
  await authenticate(context, "ADMIN");
  const slug = `cms-verification-${randomUUID()}`;
  const createPayload = projectPayload(slug);
  let id: string | undefined;

  try {
    const created = await page.request.post("/api/content", { data: createPayload });
    expect(created.status()).toBe(201);
    id = (await created.json()).item.id;

    const duplicate = await page.request.post("/api/content", {
      data: { ...createPayload, title: "This must not replace the first record" },
    });
    expect(duplicate.status()).toBe(409);

    const edited = await page.request.post("/api/content", {
      data: { ...createPayload, id, title: "Temporary CMS verification project edited" },
    });
    expect(edited.status()).toBe(201);

    const items = (await (await page.request.get("/api/content")).json()).items as Array<{
      slug: string;
      title: string;
    }>;
    expect(items.find((item) => item.slug === slug)?.title).toBe(
      "Temporary CMS verification project edited",
    );
  } finally {
    if (id) {
      const deleted = await page.request.delete("/api/content", {
        data: { kind: "project", id },
      });
      expect(deleted.status()).toBe(201);
    }
  }

  const remaining = (await (await page.request.get("/api/content")).json()).items as Array<{
    slug: string;
  }>;
  expect(remaining.some((item) => item.slug === slug)).toBe(false);
});

test("draft content stays private and remains editable in the CMS", async ({ context, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The stateful CMS workflow is viewport-independent.");
  await authenticate(context, "ADMIN");
  const slug = `cms-draft-${randomUUID()}`;
  const title = "Temporary private CMS draft";
  let id: string | undefined;

  try {
    const created = await page.request.post("/api/content", {
      data: { ...projectPayload(slug, title), visibility: "DRAFT" },
    });
    expect(created.status()).toBe(201);
    id = (await created.json()).item.id;

    const publicItems = (await (await page.request.get("/api/content")).json()).items as Array<{
      slug: string;
    }>;
    expect(publicItems.some((item) => item.slug === slug)).toBe(false);

    await page.goto(`/admin/new-project?kind=project&record=${id}`);
    await expect(page.getByLabel("Record").locator(`option[value="${id}"]`)).toHaveCount(1);
    await expect(page.getByLabel("Visibility")).toHaveValue("DRAFT");
    await page.getByLabel("Title", { exact: true }).fill("Unsaved title that must be discarded");
    await page.getByRole("button", { name: "Discard changes" }).click();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(title);

    await page.getByLabel("Visibility").selectOption("PUBLISHED");
    await page.getByRole("button", { name: "Save editable content" }).click();
    await expect(page.getByText("Saved and published.", { exact: false })).toBeVisible();
    const publishedItems = (await (await page.request.get("/api/content")).json()).items as Array<{
      slug: string;
    }>;
    expect(publishedItems.some((item) => item.slug === slug)).toBe(true);
  } finally {
    if (id) {
      await page.request.delete("/api/content", { data: { kind: "project", id } });
    }
  }
});
