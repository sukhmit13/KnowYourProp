import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { validateRecorderSearchPage, validateRecorderNamePage } from "./recorderSearchValidation.mjs";
import { emitRetrievalAttempt, failureCategory } from "./retrievalAttempt.mjs";

function launchOptions(chromium) {
  const options = { headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] };
  if (existsSync(chromium.executablePath())) return options;
  for (const root of ["playwright-browsers", ".cache/ms-playwright"]) {
    if (!existsSync(root)) continue;
    for (const dir of readdirSync(root)) {
      if (!/^chromium/.test(dir)) continue;
      for (const suffix of ["chrome-linux64/chrome", "chrome-linux/chrome", "chrome-headless-shell-linux64/chrome-headless-shell"]) {
        const executablePath = path.resolve(root, dir, suffix);
        if (existsSync(executablePath)) return { ...options, executablePath };
      }
    }
  }
  if (process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE) {
    options.executablePath = process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  }
  return options;
}

export async function loadRecorderResults(page, { url, pin, ownerName }) {
  const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  const input = {
    status: response?.status(), url: page.url(), pin, ownerName,
    body: await page.locator("body").innerText(),
    headers: await page.locator("table tr").first().textContent({ timeout: 1000 }).catch(() => ""),
  };
  return ownerName ? validateRecorderNamePage(input) : validateRecorderSearchPage(input);
}

/**
 * The "View" link in the row for one document number. The page is searched once, in the
 * browser, for a cell holding exactly that number. Reading the rows one at a time cost a
 * round trip per row, and a partial match could open another document.
 */
export async function findDocumentLink(page, documentNumber) {
  const wanted = String(documentNumber || "").trim();
  if (!wanted) return null;
  const handle = await page.evaluateHandle(number => {
    for (const row of document.querySelectorAll("table tr")) {
      if (Array.from(row.querySelectorAll("td")).some(cell => (cell.innerText || "").trim() === number)) {
        const link = row.querySelector("a");
        if (link) return link;
      }
    }
    return null;
  }, wanted);
  return handle.asElement();
}

async function connector() {
  const { ReplitConnectors } = await import("@replit/connectors-sdk");
  return new ReplitConnectors();
}

/**
 * Direct access remains free of provider charges. A verified failure switches to
 * a short-lived hosted browser. Call close() in finally, not browser.close():
 * deleting the provider session is what stops its metered lifetime.
 */
export async function openRecorderBrowser(chromium, options, dependencies = {}) {
  const log = options.log || (() => {});
  const source = "recorder";
  const scope = options.scope || (options.ownerName ? "owner-search" : "parcel-search");
  const observe = dependencies.observe || options.observe || emitRetrievalAttempt;
  const ttl = Math.max(120, Math.min(240, Number(options.sessionTtlSeconds) || 120));
  const label = "Recorder";
  const load = dependencies.load || loadRecorderResults;
  let browser;
  const directStarted = Date.now();
  // Set by the server when direct access failed minutes ago (recorderRoute.ts).
  const skipDirect = options.skipDirect ?? process.env.RECORDER_SKIP_DIRECT === "1";
  if (skipDirect) log(`Direct ${label} access failed recently; using the connected hosted browser.`);
  else try {
    browser = await chromium.launch(launchOptions(chromium));
    // browser.newPage() makes a context that refuses more tabs, and documents are read in several.
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 900 });
    const validation = await load(page, options);
    observe({ source, scope, method: "direct", outcome: "success", elapsedMs: Date.now() - directStarted });
    return { browser, page, validation, remote: false, close: async () => { await browser.close(); } };
  } catch (error) {
    observe({ source, scope, method: "direct", outcome: "failure", reason: failureCategory(error), elapsedMs: Date.now() - directStarted });
    await browser?.close().catch(() => {});
    log(`Direct ${label} access failed; trying the connected hosted browser.`);
  }

  let service;
  let id;
  let remoteBrowser;
  let closed = false;
  const started = Date.now();
  const close = async () => {
    if (closed) return;
    closed = true;
    await remoteBrowser?.close().catch(() => {});
    if (id) {
      try {
        const response = await service.proxy("firecrawl", `/interact/${id}`, { method: "DELETE" });
        if (!response.ok) log(`Hosted ${label} session cleanup HTTP ${response.status}; its ${ttl}-second expiry remains in place.`);
      } catch {
        log(`Hosted ${label} session cleanup failed; its ${ttl}-second expiry remains in place.`);
      }
      log(`Hosted ${label} browser closed after ${Math.ceil((Date.now() - started) / 1000)} seconds.`);
    }
  };
  try {
    service = await (dependencies.connector || connector)();
    // The connector API base already includes /v2. No prompt/agent surcharge.
    let response;
    for (let attempt = 0; attempt < 2; attempt++) {
      response = await service.proxy("firecrawl", "/interact", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ttl, activityTtl: 45 }),
      });
      if (response.status !== 429 || attempt === 1) break;
      // Provider plan limits can allow only two session starts per minute.
      // Waiting here is not billed browser time: no session exists yet.
      const seconds = Math.min(65, Math.max(1, Number(response.headers?.get("retry-after")) || 60));
      log(`Hosted Recorder session-start rate limit; retrying once in ${seconds} seconds.`);
      await (dependencies.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms))))(seconds * 1000);
    }
    if (!response.ok) throw new Error(`Hosted Recorder session unavailable (HTTP ${response.status})`);
    const session = await response.json();
    id = session.id;
    if (!session.success || !id || typeof session.cdpUrl !== "string") {
      throw new Error("Hosted Recorder session was not created");
    }
    // Never log the CDP URL: it carries a session access token.
    try {
      remoteBrowser = await chromium.connectOverCDP(session.cdpUrl, { timeout: 20000 });
    } catch {
      throw new Error("Could not connect to the hosted Recorder browser");
    }
    const context = remoteBrowser.contexts()[0];
    if (!context) throw new Error("Hosted Recorder browser has no context");
    const page = await context.newPage();
    const validation = await load(page, options);
    observe({ source, scope, method: "firecrawl", outcome: "success", elapsedMs: Date.now() - started });
    return { browser: remoteBrowser, page, validation, remote: true, expiresAt: Date.now() + ttl * 1000 - 15000, close };
  } catch (error) {
    observe({ source, scope, method: "firecrawl", outcome: "failure", reason: failureCategory(error), elapsedMs: Date.now() - started });
    await close();
    throw error;
  }
}

/** Fetch in the browser, not the local Playwright request client: hosted sessions
 * need the hosted network route as well as their cookies. Reject HTML block pages.
 */
export async function fetchRecorderPdf(page, url) {
  const parsed = new URL(url);
  if (parsed.origin !== "https://crs.cookcountyclerkil.gov" || parsed.pathname !== "/Document/DisplayPdf") {
    throw new Error("Unexpected Recorder PDF location");
  }
  const result = await page.evaluate(async (pdfUrl) => {
    const response = await fetch(pdfUrl, { signal: AbortSignal.timeout(45000) });
    if (!response.ok) throw new Error(`Recorder PDF HTTP ${response.status}`);
    const limit = 25 * 1024 * 1024;
    if (Number(response.headers.get("content-length")) > limit) throw new Error("Recorder PDF exceeds size limit");
    const reader = response.body.getReader();
    const chunks = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) { await reader.cancel(); throw new Error("Recorder PDF exceeds size limit"); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") throw new Error("Recorder returned a non-PDF response");
    let binary = "";
    for (let i = 0; i < length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(binary);
  }, url);
  return Buffer.from(result, "base64");
}
