import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { findDocumentLink } from "./recorderBrowser.mjs";
import { createLimiter } from "./recorderDocIngest";

const row = (number: string, id: string) => `<tr><td></td><td><a id="${id}" href="#${id}">View</a></td><td><span> ${number} </span></td><td>1/2/2020</td></tr>`;

test("a document's link is found by its exact number, never by part of a longer one", async () => {
  const browser = await chromium.launch({ executablePath: process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  try {
    const page = await browser.newPage();
    await page.setContent(`<table><tr><th>Doc Number</th></tr>${row("20101234567", "longer")}${row("2010123456", "exact")}</table>`);
    const link = await findDocumentLink(page, "2010123456");
    assert.equal(await link!.getAttribute("id"), "exact");
    assert.equal(await findDocumentLink(page, "201012345"), null);
    assert.equal(await findDocumentLink(page, ""), null);
  } finally { await browser.close(); }
});

test("documents are read as they arrive, never more than the limit at once", async () => {
  const limit = createLimiter(4);
  let running = 0, most = 0;
  const order: number[] = [];
  const jobs = Array.from({ length: 20 }, (_, i) => limit(async () => {
    most = Math.max(most, ++running);
    order.push(i);
    await new Promise(resolve => setTimeout(resolve, 2));
    running--;
    if (i === 5) throw new Error("unreadable");
  }).catch(() => {}));
  await Promise.all(jobs);
  assert.equal(most, 4);
  assert.deepEqual(order, Array.from({ length: 20 }, (_, i) => i));
});
