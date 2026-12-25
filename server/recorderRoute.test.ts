import assert from "node:assert/strict";
import test from "node:test";
import { directRecorderResting, noteRecorderRoute } from "./recorderRoute";
import { openRecorderBrowser } from "./recorderBrowser.mjs";

const event = (method: string, outcome: string, source = "recorder") => ({ source, method, outcome });

test("direct access rests half an hour after failing, and returns when it or the hosted browser changes", () => {
  noteRecorderRoute(event("direct", "failure", "treasurer"), 1000);
  assert.equal(directRecorderResting(1000), false);
  noteRecorderRoute(event("direct", "failure"), 1000);
  assert.equal(directRecorderResting(1000 + 29 * 60_000), true);
  assert.equal(directRecorderResting(1000 + 31 * 60_000), false);
  noteRecorderRoute(event("firecrawl", "failure"), 2000);
  assert.equal(directRecorderResting(3000), false);
  noteRecorderRoute(event("direct", "failure"), 4000);
  noteRecorderRoute(event("direct", "success"), 5000);
  assert.equal(directRecorderResting(5000), false);
});

test("a resting direct route goes straight to the hosted browser", async () => {
  let launched = 0;
  const chromium: any = { executablePath: () => "/bin/sh", launch: async () => { launched++; throw new Error("blocked"); } };
  const connector = async () => { throw new Error("hosted unavailable"); };
  const open = (skipDirect: boolean) => openRecorderBrowser(chromium, { skipDirect }, { connector, observe: () => {} } as any);
  await assert.rejects(open(true), /hosted unavailable/);
  assert.equal(launched, 0);
  await assert.rejects(open(false), /hosted unavailable/);
  assert.equal(launched, 1);
});

test("direct access can open the extra tabs the documents are read in", async () => {
  const { chromium } = await import("playwright");
  const executablePath = process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const browser: any = { executablePath: () => process.execPath, launch: () => chromium.launch({ args: ["--no-sandbox"], ...(executablePath ? { executablePath } : {}) }) };
  const session = await openRecorderBrowser(browser, { url: "", skipDirect: false }, { load: async () => ({ noResults: false }), observe: () => {} } as any);
  try {
    await (await session.page.context().newPage()).close();
    await (await session.browser.contexts()[0].newPage()).close();
  } finally { await session.close(); }
});
