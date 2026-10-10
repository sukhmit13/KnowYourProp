import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const domain = process.env.REPLIT_DEV_DOMAIN;
if (!domain) throw new Error("REPLIT_DEV_DOMAIN is required");
const base = `https://${domain}/__mockup/preview/print-samples/`;
const out = "generated-artifacts/print-samples";
await fs.mkdir(out, { recursive: true });

// Reuse an existing Chromium download when the installed Playwright package
// expects a newer cache revision. Do not download another browser for samples.
let executablePath;
for (const entry of await fs.readdir(".cache/ms-playwright")) {
  if (!/^chromium-\d+$/.test(entry)) continue;
  const candidate = `${process.cwd()}/.cache/ms-playwright/${entry}/chrome-linux64/chrome`;
  try { await fs.access(candidate); executablePath = candidate; break; } catch {}
}
if (!executablePath) throw new Error("No cached Chromium executable found");
const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
try {
  for (const [component, filename] of [
    ["ConsultantReport", "consultant-report-sample"],
    ["PitchDeck", "pitch-deck-sample"],
  ].filter(([component]) => !process.argv[2] || component === process.argv[2])) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    const errors = [];
    page.on("pageerror", err => errors.push(err.message));
    await page.goto(base + component, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector("[data-sample-page]", { timeout: 30000 });
    const sheets = page.locator("[data-sample-page]");
    assert.equal(await sheets.count(), 5, `${component}: default page count`);
    assert.equal(await sheets.locator('svg[data-testid="img-logo"]').count(), 5, `${component}: website logo on each page`);
    const group = page.getByRole("checkbox", { name: "Include Property & zoning", exact: true });
    const child = page.getByRole("checkbox", { name: "Include Physical property facts", exact: true });
    await child.uncheck();
    assert.equal(await group.evaluate(el => el.indeterminate), true, "Partial section state");
    assert.equal(await sheets.count(), 5, "Partial section keeps its chapter");
    await group.check();
    assert.equal(await child.isChecked(), true, "Parent selects every subsection");
    await group.uncheck();
    assert.equal(await sheets.count(), 4, "Unchecked section removes its chapter");
    await page.getByRole("button", { name: "Clear all", exact: true }).click();
    assert.equal(await sheets.count(), 1, "Cover remains without selected chapters");
    assert.equal(await page.getByRole("button", { name: "Print selected sample", exact: true }).isDisabled(), true);
    await child.check();
    assert.equal(await sheets.count(), 2, "One subsection restores only its chapter");
    await page.getByRole("button", { name: "Select all", exact: true }).click();
    assert.equal(await sheets.count(), 5);

    await page.screenshot({ path: `${out}/${filename}.jpg`, type: "jpeg", quality: 80 });
    await page.emulateMedia({ media: "print" });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator(".sample-controls").isVisible(), false, "Controls hidden in print");
    const sizes = await sheets.evaluateAll(elements => elements.map(el => ({
      width: el.getBoundingClientRect().width,
      height: el.getBoundingClientRect().height,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      text: el.textContent,
    })));
    for (const [i, sheet] of sizes.entries()) {
      assert(sheet.width > 500 && sheet.height > 400, `Sheet ${i + 1} has physical dimensions`);
      assert(sheet.scrollHeight <= sheet.clientHeight + 3, `Sheet ${i + 1} overflows vertically`);
      assert(sheet.scrollWidth <= sheet.clientWidth + 3, `Sheet ${i + 1} overflows horizontally`);
      assert(/illustrative/i.test(sheet.text), `Sheet ${i + 1} discloses sample status`);
    }
    await page.pdf({
      path: `${out}/${filename}.pdf`,
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
    });
    const info = execFileSync("pdfinfo", [`${out}/${filename}.pdf`], { encoding: "utf8" });
    assert.match(info, /Pages:\s+5\b/, "PDF has exactly five pages");
    const dimensions = info.match(/Page size:\s+([\d.]+) x ([\d.]+) pts/);
    assert(dimensions, "PDF physical dimensions available");
    const expected = component === "ConsultantReport" ? [612, 792] : [960, 540];
    assert(Math.abs(Number(dimensions[1]) - expected[0]) < 1, "PDF width matches intended format");
    assert(Math.abs(Number(dimensions[2]) - expected[1]) < 1, "PDF height matches intended format");
    assert.deepEqual(errors, [], `${component}: browser errors`);
    console.log(JSON.stringify({ component, pages: sizes.length, sizes: sizes.map(({ text, ...size }) => size), errors }));
    await page.close();
  }
} finally {
  await browser.close();
}
