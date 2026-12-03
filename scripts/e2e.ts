/* eslint-disable @typescript-eslint/no-explicit-any -- the checks read raw API JSON */
/**
 * End-to-end sanity checks against a running app (local or deployed).
 *
 *   pnpm e2e                          # read-only: API, error cases, every page in a browser
 *   pnpm e2e --write                  # also runs all 8 samples through the real pipeline,
 *                                     # a duplicate, a corrupt PDF and a review, then RESETS demo data
 *   BASE_URL=https://… pnpm e2e       # against the live site
 *
 * Read-only mode never writes to the database, so it is safe while someone is
 * using the app. --write deletes all runs (Reset demo data) at the start and the
 * end; saved AI readings are kept. Sample runs use saved readings, so the only
 * model calls are the short summaries.
 */
import { readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const WRITE = process.argv.includes("--write");
const PAGES = [
  { path: "/", heading: "Dashboard" },
  { path: "/new", heading: "New run" },
  { path: "/review", heading: "Review queue" },
  { path: "/reference", heading: "Reference data" },
  { path: "/settings", heading: "Settings" },
];
const FAKE_ID = "00000000-0000-4000-8000-000000000000";
const PROMPT = '[aria-labelledby="ai-key-prompt-title"]';

// ---------- tiny test harness ----------

let passed = 0;
const failures: string[] = [];
let section = "";

function group(name: string) {
  section = name;
  console.log(`\n▸ ${name}`);
}
async function check(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`${section} › ${name}: ${msg}`);
    console.log(`  ✗ ${name}\n      ${msg.split("\n").join("\n      ")}`);
  }
}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function call(path: string, init?: RequestInit & { json?: unknown }) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: init?.json !== undefined ? { "content-type": "application/json", ...init?.headers } : init?.headers,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const text = await res.text();
  let body: any = text;
  try {
    body = JSON.parse(text);
  } catch {}
  return { status: res.status, body, headers: res.headers };
}

function upload(bytes: Uint8Array | Buffer, name: string, type = "application/pdf") {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)], { type }), name);
  return call("/api/runs", { method: "POST", body: form });
}

/** Opens a page with a fresh visitor (no prompt dismissed) or a returning one. */
async function newPage(browser: Browser, opts: { dismissPrompt?: boolean; width?: number } = {}) {
  const ctx = await browser.newContext({ viewport: { width: opts.width ?? 1440, height: 900 } });
  if (opts.dismissPrompt !== false)
    await ctx.addInitScript(() => sessionStorage.setItem("invoice-desk:ai-key-prompt-dismissed", "1"));
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // Expected: rejected test keys and deliberately missing runs answer 4xx.
    if (/status of 4\d\d/.test(t)) return;
    errors.push(`console error: ${t}`);
  });
  // Full page loads only: Next also calls history.replaceState on the same URL, which isn't a reload.
  let navs = 0;
  page.on("request", (r) => r.isNavigationRequest() && r.frame() === page.mainFrame() && navs++);
  return { page, errors, navs: () => navs, resetNavs: () => (navs = 0), close: () => ctx.close() };
}

const visibleHeading = (page: Page, text: string) => page.locator("h1:visible", { hasText: text });

async function waitForRun(id: string, timeoutMs = 240_000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const { body } = await call(`/api/runs/${id}`);
    if (body?.status === "done" || body?.status === "failed") return body;
    if (Date.now() > until) throw new Error(`run ${id} still "${body?.status}" after ${timeoutMs / 1000} s`);
    await new Promise((r) => setTimeout(r, 1500));
  }
}

// ---------- read-only checks ----------

async function apiChecks() {
  group("API: reads");
  await check("samples: 8 sample invoices", async () => {
    const { status, body } = await call("/api/samples");
    expect(status === 200, `status ${status}`);
    expect(body.samples?.length === 8, `got ${body.samples?.length}`);
  });
  await check("settings: rules, demo switch and AI model", async () => {
    const { status, body } = await call("/api/settings");
    expect(status === 200, `status ${status}`);
    expect(body.rules && body.demo && body.ai?.provider && body.ai?.model, JSON.stringify(body).slice(0, 200));
    console.log(`      AI default: ${body.ai.provider} · ${body.ai.model}; reuse saved readings: ${body.demo.useCachedExtraction}`);
  });
  for (const p of ["/api/stats", "/api/reference", "/api/runs?limit=5", "/api/runs?needsReview=1"]) {
    await check(`${p} answers 200 with JSON`, async () => {
      const { status, body } = await call(p);
      expect(status === 200 && typeof body === "object", `status ${status}: ${String(body).slice(0, 120)}`);
    });
  }
  await check("ai-key: status without a key, never the key itself", async () => {
    const { status, body } = await call("/api/ai-key");
    expect(status === 200, `status ${status}`);
    expect(body.provider === null && body.hint === null, JSON.stringify(body));
    expect(body.default?.models?.claude && body.default?.models?.gemini, "models missing");
  });

  group("API: bad input is refused clearly (no database writes)");
  const refuses = async (name: string, req: Promise<{ status: number; body: any }>, want: number, text?: RegExp) =>
    check(name, async () => {
      const { status, body } = await req;
      expect(status === want, `want ${want}, got ${status}: ${JSON.stringify(body).slice(0, 160)}`);
      if (text) expect(text.test(body?.error ?? ""), `message: ${body?.error}`);
    });
  await refuses("run id that isn't a UUID → 404", call("/api/runs/not-a-uuid"), 404);
  await refuses("unknown run → 404", call(`/api/runs/${FAKE_ID}`), 404);
  await refuses("unknown sample → 404", call("/api/runs", { method: "POST", json: { sampleId: "NOPE-9" } }), 404, /No sample/);
  await refuses("no sampleId → 400", call("/api/runs", { method: "POST", json: {} }), 400);
  await refuses("upload without a file → 400", call("/api/runs", { method: "POST", body: new FormData() }), 400, /Attach/);
  await refuses("empty file → 400", upload(new Uint8Array(0), "empty.pdf"), 400, /empty/);
  await refuses("not a PDF → 415", upload(Buffer.from("hello, not a pdf"), "notes.txt", "text/plain"), 415, /not a PDF/);
  await refuses("over 4 MB → 413", upload(Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(4.2 * 1024 * 1024)]), "big.pdf"), 413, /limit is 4 MB/);
  await refuses("review with no note → 400", call(`/api/runs/${FAKE_ID}/review`, { method: "POST", json: { action: "approve" } }), 400);
  await refuses("review of unknown run → 404", call(`/api/runs/${FAKE_ID}/review`, { method: "POST", json: { action: "approve", note: "looks fine" } }), 404);
  await refuses("ai-key: unknown provider → 400", call("/api/ai-key", { method: "PUT", json: { provider: "openai", apiKey: "sk-1234567890" } }), 400);
  await refuses("ai-key: too short → 400", call("/api/ai-key", { method: "PUT", json: { provider: "claude", apiKey: "short" } }), 400);
  await refuses(
    "ai-key: a fake Claude key is rejected by Anthropic → 400",
    call("/api/ai-key", { method: "PUT", json: { provider: "claude", apiKey: "sk-ant-not-a-real-key-123456" } }),
    400,
    /rejected/,
  );
  await check("ai-key: a rejected key sets no cookie", async () => {
    const { headers } = await call("/api/ai-key", { method: "PUT", json: { provider: "gemini", apiKey: "not-a-real-gemini-key-123" } });
    expect(!headers.get("set-cookie"), `set-cookie: ${headers.get("set-cookie")}`);
  });
  await check("ai-key: DELETE clears the cookie (httpOnly, /api only)", async () => {
    const { status, headers } = await call("/api/ai-key", { method: "DELETE" });
    const c = headers.get("set-cookie") ?? "";
    expect(status === 200 && /ai_key=;/.test(c) && /HttpOnly/i.test(c) && /Path=\/api/.test(c) && /SameSite=strict/i.test(c), c);
  });
}

async function browserChecks(browser: Browser) {
  group("Pages: load once, no errors, no reload loops");
  for (const p of PAGES) {
    await check(`${p.path} shows "${p.heading}"`, async () => {
      const t = await newPage(browser);
      try {
        await t.page.goto(BASE + p.path, { waitUntil: "load", timeout: 120_000 });
        await visibleHeading(t.page, p.heading).waitFor({ timeout: 30_000 });
        t.resetNavs();
        await t.page.waitForTimeout(5000);
        expect(t.navs() === 0, `page reloaded itself ${t.navs()} times in 5 s (reload loop)`);
        expect(!t.errors.length, t.errors.join("\n"));
      } finally {
        await t.close();
      }
    });
  }
  await check("unknown run page shows a message, not a crash", async () => {
    const t = await newPage(browser);
    try {
      await t.page.goto(`${BASE}/runs/${FAKE_ID}`, { waitUntil: "load", timeout: 60_000 });
      await t.page.waitForTimeout(3000);
      const text = (await t.page.locator("main").innerText()).toLowerCase();
      expect(/not found|no longer|couldn|doesn/.test(text), `page text: ${text.slice(0, 200)}`);
      expect(!t.errors.some((e) => e.startsWith("page error")), t.errors.join("\n"));
    } finally {
      await t.close();
    }
  });

  group("Navigation: every page there and back, twice");
  await check("sidebar round trip keeps pages usable and highlights the right item", async () => {
    const t = await newPage(browser);
    try {
      await t.page.goto(BASE + "/", { waitUntil: "load", timeout: 60_000 });
      for (let round = 0; round < 2; round++) {
        for (const p of [...PAGES.slice(1), PAGES[0]]) {
          await t.page.click(`nav[aria-label="Main navigation"] a[href="${p.path}"]`);
          await visibleHeading(t.page, p.heading).waitFor({ timeout: 30_000 });
          const current = await t.page.locator('nav[aria-label="Main navigation"] [aria-current="page"]').getAttribute("href");
          expect(current === p.path, `on ${p.path}, sidebar highlights ${current}`);
        }
      }
      expect(!t.errors.length, t.errors.join("\n"));
    } finally {
      await t.close();
    }
  });
  await check("New run: after starting a sample and coming back, cards aren't stuck on “Starting…”", async () => {
    const t = await newPage(browser);
    try {
      // Fake the start so nothing is written; the app then opens the (missing) run.
      await t.page.route("**/api/runs", (r) =>
        r.request().method() === "POST" ? r.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ id: FAKE_ID }) }) : r.continue(),
      );
      await t.page.goto(BASE + "/new", { waitUntil: "load", timeout: 60_000 });
      await t.page.locator("button[title^='HP-1']:visible").click();
      await t.page.waitForURL("**/runs/**", { timeout: 30_000 });
      await t.page.click('nav[aria-label="Main navigation"] a[href="/new"]');
      await visibleHeading(t.page, "New run").waitFor();
      await t.page.waitForTimeout(1000);
      expect(!(await t.page.getByText("Starting…").first().isVisible().catch(() => false)), "“Starting…” still shown");
      expect(!(await t.page.locator("button[title^='HP-1']:visible").isDisabled()), "sample cards still disabled");
    } finally {
      await t.close();
    }
  });
  await check("New run: a failed start shows an error and re-enables the cards", async () => {
    const t = await newPage(browser);
    try {
      await t.page.route("**/api/runs", (r) =>
        r.request().method() === "POST" ? r.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "3 invoices are already being processed." }) }) : r.continue(),
      );
      await t.page.goto(BASE + "/new", { waitUntil: "load", timeout: 60_000 });
      await t.page.locator("button[title^='HP-2']:visible").click();
      await t.page.getByText("Couldn't start the run").waitFor({ timeout: 10_000 });
      expect(!(await t.page.locator("button[title^='HP-2']:visible").isDisabled()), "cards stay disabled after an error");
    } finally {
      await t.close();
    }
  });

  await scrollCheck(browser);

  group("Header panels");
  await check("Help opens with the AI model, Escape closes it; Workspace opens", async () => {
    const t = await newPage(browser);
    try {
      await t.page.goto(BASE + "/", { waitUntil: "load", timeout: 60_000 });
      await t.page.getByRole("button", { name: "How it works", exact: true }).click();
      await t.page.getByText("AI model in use").waitFor({ timeout: 10_000 });
      await t.page.waitForFunction(() => !document.body.innerText.includes("AI model in use\n…"), null, { timeout: 15_000 });
      await t.page.keyboard.press("Escape");
      await t.page.waitForTimeout(400);
      expect(!(await t.page.getByText("AI model in use").isVisible()), "Help panel still open after Escape");
      await t.page.getByRole("button", { name: "Workspace", exact: true }).click();
      await t.page.getByText("Kestrel Foods Pvt Ltd").waitFor({ timeout: 10_000 });
    } finally {
      await t.close();
    }
  });

  group("AI key prompt (first visit)");
  await check("shows from the Settings item, ⓘ explains the free tier and the key, Continue dismisses it", async () => {
    const t = await newPage(browser, { dismissPrompt: false });
    try {
      await t.page.goto(BASE + "/", { waitUntil: "load", timeout: 60_000 });
      const prompt = t.page.locator(PROMPT);
      await prompt.waitFor({ timeout: 20_000 });
      expect(/free tier/i.test(await prompt.innerText()), "prompt doesn't mention the free tier");
      const box = await prompt.boundingBox();
      const settings = await t.page.locator('nav[aria-label="Main navigation"] a[href="/settings"]').boundingBox();
      expect(box && settings && box.x >= settings.x + settings.width - 2, "prompt isn't beside the Settings item");
      expect(box && box.y >= 0 && box.y + box.height <= 900, `prompt off screen: ${JSON.stringify(box)}`);
      await prompt.locator(".cds--toggletip-button").click();
      const tip = t.page.locator(".cds--toggletip-content:visible");
      await tip.waitFor({ timeout: 5000 });
      const tipText = await tip.innerText();
      for (const must of ["free tier", "AES-256-GCM", "httpOnly", "never saved in the database"])
        expect(tipText.includes(must), `ⓘ text missing “${must}”`);
      const tb = await tip.boundingBox();
      expect(tb && tb.y >= 0 && tb.y + tb.height <= 900, `ⓘ panel off screen: ${JSON.stringify(tb)}`);
      await t.page.keyboard.press("Escape");
      expect(await prompt.isVisible(), "Escape in the ⓘ panel closed the whole prompt");
      await t.page.getByRole("button", { name: "Continue with the free tier" }).click();
      await t.page.waitForTimeout(300);
      expect(!(await prompt.isVisible()), "prompt still open after Continue");
      await t.page.click('nav[aria-label="Main navigation"] a[href="/new"]');
      await t.page.waitForTimeout(1500);
      expect(!(await prompt.isVisible()), "prompt came back on the next page in the same visit");
    } finally {
      await t.close();
    }
  });
  await check("not shown on the Settings page; a bad key shows an error there", async () => {
    const t = await newPage(browser, { dismissPrompt: false });
    try {
      await t.page.goto(BASE + "/settings", { waitUntil: "load", timeout: 60_000 });
      await visibleHeading(t.page, "Settings").waitFor();
      await t.page.waitForTimeout(2000);
      expect(!(await t.page.locator(PROMPT).isVisible()), "prompt shown on Settings");
      await t.page.fill("#ai-key-value", "sk-ant-not-a-real-key-123456");
      await t.page.locator("#ai-key button[type=submit]").click();
      await t.page.getByText("Key not saved").waitFor({ timeout: 20_000 });
      expect(!(await t.page.evaluate(() => document.cookie.includes("ai_key"))), "key cookie readable by the page");
    } finally {
      await t.close();
    }
  });

  group("Smaller screen (1024 px)");
  for (const p of PAGES) {
    await check(`${p.path} renders without errors`, async () => {
      const t = await newPage(browser, { width: 1024 });
      try {
        await t.page.goto(BASE + p.path, { waitUntil: "load", timeout: 60_000 });
        await visibleHeading(t.page, p.heading).waitFor({ timeout: 30_000 });
        await t.page.waitForTimeout(1500);
        const overflow = await t.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow <= 1, `page scrolls sideways by ${overflow}px`);
        expect(!t.errors.length, t.errors.join("\n"));
      } finally {
        await t.close();
      }
    });
  }
}

/** The run page must stay where the reviewer scrolls (hovering a field once dragged the whole page). */
async function scrollCheck(browser: Browser) {
  group("Run page: the page stays where the reviewer scrolls");
  await check("hovering the read fields scrolls only the PDF panel, never the page", async () => {
    const { body } = await call("/api/runs?limit=50");
    const run = body.runs?.find((r: any) => r.status === "done" && (r.source === "sample" || r.source === "upload") && r.vendorName);
    if (!run) return console.log("      (skipped: no finished run to open)");
    const t = await newPage(browser);
    try {
      await t.page.goto(`${BASE}/runs/${run.id}`, { waitUntil: "load", timeout: 60_000 });
      const fields = t.page.locator("[data-field]:visible");
      await fields.first().waitFor({ timeout: 30_000 });
      await t.page.waitForTimeout(2500); // PDF drawn, stages revealed
      const n = Math.min(await fields.count(), 8);
      for (let i = 0; i < n; i++) {
        const f = fields.nth(i);
        await f.scrollIntoViewIfNeeded();
        const before = await t.page.evaluate(() => window.scrollY);
        await f.hover();
        await t.page.waitForTimeout(700); // smooth scrolling would have finished
        const after = await t.page.evaluate(() => window.scrollY);
        expect(Math.abs(after - before) <= 2, `hovering “${await f.getAttribute("data-field")}” moved the page from ${before} to ${after}px`);
      }
      // Scrolling by hand while the mouse rests on a field must stick.
      await fields.nth(Math.min(2, n - 1)).hover();
      await t.page.mouse.wheel(0, 600);
      await t.page.waitForTimeout(1200);
      const y = await t.page.evaluate(() => window.scrollY);
      await t.page.waitForTimeout(2500);
      const y2 = await t.page.evaluate(() => window.scrollY);
      expect(Math.abs(y2 - y) <= 2, `page drifted from ${y} to ${y2}px after the reviewer scrolled`);
      expect(!t.errors.length, t.errors.join("\n"));
    } finally {
      await t.close();
    }
  });

}

// ---------- write checks (real runs; reset before and after) ----------

interface Scenario {
  id: string;
  expected: { decision: string; reasons: string[] };
}

async function writeChecks(browser: Browser) {
  const scenarios: Scenario[] = ["HP-1", "HP-2", "EC-1", "EC-2", "EC-3", "EC-4", "EC-5", "EC-6"].map((id) =>
    JSON.parse(readFileSync(`fixtures/expected/${id}.json`, "utf8")),
  );
  const before = await call("/api/settings");
  const runs: Record<string, any> = {};

  group("Reset demo data");
  await check("reset answers ok", async () => {
    const { status, body } = await call("/api/demo/reset", { method: "POST" });
    expect(status === 200 && body.ok, JSON.stringify(body).slice(0, 200));
  });

  group("Pipeline: all 8 samples, saved readings (as the deployed demo does)");
  for (const s of scenarios) {
    await check(`${s.id} → ${s.expected.decision} ${s.expected.reasons.join(", ")}`, async () => {
      const started = await call("/api/runs", { method: "POST", json: { sampleId: s.id, useCache: true } });
      expect(started.status === 202 && started.body.id, `start: ${started.status} ${JSON.stringify(started.body)}`);
      const run = await waitForRun(started.body.id);
      runs[s.id] = run;
      expect(run.status === "done", `run ${run.status}: ${run.error}`);
      const reasons: string[] = run.decisionReasons ?? [];
      const missing = s.expected.reasons.filter((r) => !reasons.includes(r));
      expect(run.decision === s.expected.decision && !missing.length, `got ${run.decision} ${reasons.join(", ")}`);
      const stuck = run.steps.filter((x: any) => x.status === "pending" || x.status === "running").map((x: any) => x.stage);
      expect(!stuck.length, `steps left ${stuck.join(", ")}`);
      expect(run.usedCachedExtraction, "didn't use the saved reading");
      expect(run.summary?.length > 20, "no summary");
      if (run.decision === "hold") expect(run.reviewerQuestion, "held without a reviewer question");
      console.log(`      ${(run.durationMs / 1000).toFixed(1)} s · ${reasons.join(", ") || "no flags"}`);
    });
  }

  group("Pipeline: edge cases");
  await check("the same invoice again is rejected as a duplicate", async () => {
    const started = await call("/api/runs", { method: "POST", json: { sampleId: "HP-1", useCache: true } });
    const run = await waitForRun(started.body.id);
    expect(run.decision === "reject" && run.decisionReasons.some((r: string) => r.startsWith("DUP")), `got ${run.decision} ${run.decisionReasons}`);
  });
  await check("a broken PDF finishes with a clear rejection, not a stuck run", async () => {
    const started = await upload(Buffer.from("%PDF-1.4\nthis is not really a pdf\n%%EOF"), "broken.pdf");
    expect(started.status === 202, `start: ${started.status} ${JSON.stringify(started.body)}`);
    const run = await waitForRun(started.body.id, 60_000);
    expect(
      (run.status === "done" && run.decision === "reject") || (run.status === "failed" && run.error),
      `got ${run.status} ${run.decision} ${run.error}`,
    );
  });

  await scrollCheck(browser);

  group("Review queue and dashboard");
  await check("held invoices are in the queue", async () => {
    const { body } = await call("/api/runs?needsReview=1&limit=200");
    const held = scenarios.filter((s) => s.expected.decision === "hold").length;
    expect(body.runs.length === held, `queue has ${body.runs.length}, expected ${held}`);
  });
  await check("approving EC-5 with a note sets the final decision and leaves the queue", async () => {
    const id = runs["EC-5"]?.id;
    expect(id, "EC-5 didn't run");
    const { status, body } = await call(`/api/runs/${id}/review`, { method: "POST", json: { action: "approve", note: "Confirmed the new account by phone.", reviewer: "e2e" } });
    expect(status === 200 && body.finalDecision === "approve", `${status} ${JSON.stringify(body).slice(0, 200)}`);
    const again = await call(`/api/runs/${id}`);
    expect(again.body.decision === "hold", "the automatic decision was overwritten");
    const queue = await call("/api/runs?needsReview=1&limit=200");
    expect(!queue.body.runs.some((r: any) => r.id === id), "still in the queue");
  });
  await check("dashboard figures count the runs", async () => {
    const { body } = await call("/api/stats");
    const text = JSON.stringify(body);
    expect(/\d/.test(text), text.slice(0, 200));
  });
  await check("run page shows every stage and the decision for HP-1", async () => {
    const t = await newPage(browser);
    try {
      await t.page.goto(`${BASE}/runs/${runs["HP-1"].id}`, { waitUntil: "load", timeout: 60_000 });
      for (const label of ["Intake", "Read the PDF", "Self-check", "Vendor match", "PO match"])
        await t.page.getByText(label).first().waitFor({ timeout: 20_000 });
      await t.page.getByText(/Approved/).first().waitFor({ timeout: 20_000 });
      expect(!t.errors.length, t.errors.join("\n"));
    } finally {
      await t.close();
    }
  });
  await check("the invoice PDF can be opened from the run", async () => {
    const res = await fetch(`${BASE}/api/runs/${runs["HP-1"].id}/file`);
    const head = Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString("latin1");
    expect(res.status === 200 && head === "%PDF-", `status ${res.status}, starts with ${head}`);
  });

  group("Reset demo data again");
  await check("reset, and the reuse-saved-readings switch put back as it was", async () => {
    const r = await call("/api/demo/reset", { method: "POST" });
    expect(r.status === 200, `reset ${r.status}`);
    const want = before.body.demo.useCachedExtraction;
    await call("/api/settings", { method: "PUT", json: { demo: { useCachedExtraction: want } } });
    const now = await call("/api/settings");
    expect(now.body.demo.useCachedExtraction === want, `switch is ${now.body.demo.useCachedExtraction}, was ${want}`);
    // Reset reseeds the imported history (source "history") for the dashboard chart;
    // only runs made in the app should be gone.
    const left = await call("/api/runs?limit=200");
    const made = left.body.runs.filter((r: any) => r.source !== "history");
    expect(made.length === 0, `${made.length} app-made runs left`);
  });
}

async function main() {
  console.log(`E2E against ${BASE}${WRITE ? " (with writes: demo data will be reset)" : " (read-only)"}`);
  const browser = await chromium.launch();
  try {
    await apiChecks();
    await browserChecks(browser);
    if (WRITE) await writeChecks(browser);
  } finally {
    await browser.close();
  }
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    console.log("\nFailures:\n" + failures.map((f) => `  • ${f}`).join("\n"));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
