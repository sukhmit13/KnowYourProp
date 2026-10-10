import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const domain = process.env.REPLIT_DEV_DOMAIN;
assert(domain, "REPLIT_DEV_DOMAIN is required");
const out = "generated-artifacts/print-samples";
await fs.mkdir(out, { recursive: true });
let executablePath;
for (const entry of await fs.readdir(".cache/ms-playwright")) {
  if (!/^chromium-\d+$/.test(entry)) continue;
  const candidate = `${process.cwd()}/.cache/ms-playwright/${entry}/chrome-linux64/chrome`;
  try { await fs.access(candidate); executablePath = candidate; break; } catch {}
}
assert(executablePath, "Use the existing cached Chromium");
const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`https://${domain}/__mockup/preview/full-property-report/FullPropertyReport`, {
    waitUntil: "networkidle", timeout: 60000,
  });
  const sheets = page.locator("[data-fullreport-page]");
  await sheets.first().waitFor();
  const total = await sheets.count();
  assert.equal(total, 25, "Dense record chapters continue onto another page");
  const text = await page.locator(".fr-pages").innerText();
  for (const fact of ["17-06-235-038-0000", "B1-3", "2,200", "2,400", "1916", "17,468.29"]) {
    assert(text.includes(fact), `Cached fact is rendered: ${fact}`);
  }
  assert(!/NO PROPERTY-SPECIFIC RECORDS REVIEWED|NO SOURCES CONSULTED/.test(text), "Blanket no-research notices must reflect the cached data now used");
  assert(!/City-Owned Lots|Project Insight/i.test(text), "Excluded content stays out of samples");
  const group = page.getByRole("checkbox", { name: "Include Location & Overview", exact: true });
  const child = page.getByRole("checkbox", { name: "Include Location Facts", exact: true });
  await child.uncheck();
  assert.equal(await group.evaluate(el => el.indeterminate), true, "Partial section state");
  assert.equal(await sheets.count(), total);
  await group.check();
  assert.equal(await child.isChecked(), true);
  await group.uncheck();
  assert.equal(await sheets.count(), total - 1, "Removing a section removes its page");
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  assert.equal(await sheets.count(), 3, "Cover, scope and limitations remain");
  assert.equal(await page.locator(".fr-print-button").isDisabled(), true);
  await child.check();
  assert.equal(await sheets.count(), 4, "One subsection restores one chapter");
  await page.getByRole("button", { name: "Select all", exact: true }).click();
  assert.equal(await sheets.count(), total);
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator(".fr-print-button").isVisible(), false, "Controls stay off printed pages");
  const sizes = await sheets.evaluateAll(elements => elements.map(el => {
    const body = el.querySelector(".fr-page-body");
    return {
      width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height,
      scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
      scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
      bodyOverflow: body ? body.scrollHeight - body.clientHeight : 0,
      text: el.textContent,
    };
  }));
  console.log(JSON.stringify({ overflow: sizes.flatMap((size, index) => size.bodyOverflow > 3
    ? [{ page: index + 1, bodyOverflow: size.bodyOverflow, heading: size.text.slice(0, 180) }] : []) }));
  for (const [index, size] of sizes.entries()) {
    assert(Math.abs(size.width - 816) < 1 && Math.abs(size.height - 1056) < 1, `Page ${index + 1}: Letter dimensions`);
    assert(size.scrollHeight <= size.clientHeight + 3, `Page ${index + 1}: vertical overflow`);
    assert(size.scrollWidth <= size.clientWidth + 3, `Page ${index + 1}: horizontal overflow`);
    assert(size.bodyOverflow <= 3, `Page ${index + 1}: content overlaps footer (${size.bodyOverflow}px)`);
    assert(/sample/i.test(size.text), `Page ${index + 1}: sample disclosure stays attached`);
  }
  const pdf = `${out}/1254-n-milwaukee-full-report-sample.pdf`;
  await page.pdf({ path: pdf, printBackground: true, preferCSSPageSize: true });
  const info = execFileSync("pdfinfo", [pdf], { encoding: "utf8" });
  assert.match(info, new RegExp(`Pages:\\s+${total}\\b`), "PDF page count matches preview");
  assert.match(info, /Page size:\s+612 x 792 pts/, "PDF uses Letter portrait");
  await page.emulateMedia({ media: "screen" });
  await page.setViewportSize({ width: 390, height: 874 });
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(horizontalOverflow <= 2, `Mobile horizontal overflow: ${horizontalOverflow}px`);
  await page.screenshot({ path: `${out}/1254-n-milwaukee-mobile.jpg`, type: "jpeg", quality: 85 });
  assert.deepEqual(errors, [], "No browser errors");
  console.log(JSON.stringify({ pages: total, pdf, errors, sizes: sizes.map(({ text, ...size }) => size) }));
} finally {
  await browser.close();
}
