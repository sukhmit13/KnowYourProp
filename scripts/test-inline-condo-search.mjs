import assert from "node:assert/strict";
import { chromiumLaunchOverrides } from "../server/playwrightEnv.ts";
import { chromium } from "playwright";

// Browser-local fixtures; no reports created, no authentication bypass in app code.
const origin = `https://${process.env.REPLIT_DEV_DOMAIN}`;
const building = "2024 W Iowa St, Chicago, IL 60622";
const options = [
  { unit: "2B", pin: "17063230431004", address: "2024 W IOWA ST 2B" },
  { unit: "3A", pin: "17063230431005", address: "2024 W IOWA ST 3A" },
  { unit: "3B", pin: "17063230431006", address: "2024 W IOWA ST 3B" },
];
const browser = await chromium.launch({ headless: true, ...chromiumLaunchOverrides(chromium) });
try {
  for (const entryPoint of ["home", "closer", "sidebar"]) {
    for (const width of [1440, 390]) {
      if (process.env.CONDO_ENTRY_POINT && process.env.CONDO_ENTRY_POINT !== entryPoint) continue;
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/api/auth/me", r => r.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
      for (const path of ["runs", "compare-history"]) {
        await page.route(`**/api/${path}`, r => r.fulfill({ contentType: "application/json", body: "[]" }));
      }
      await page.route("**/api/geocoding/autocomplete?*", r => r.fulfill({
        contentType: "application/json", body: JSON.stringify([{ address: building }]),
      }));
      await page.route("**/api/geocoding/lookup", r => r.fulfill({
        contentType: "application/json", body: JSON.stringify({ formattedAddress: building, city: "chicago", lat: 41.89, lon: -87.67 }),
      }));
      await page.route("**/api/condo-units", r => {
        const address = r.request().postDataJSON().address;
        const exact = options.find(option => address.includes(`Unit ${option.unit}`));
        return r.fulfill({ contentType: "application/json", body: JSON.stringify({
          applies: true, unitCandidates: options, ...(exact ? { pin: exact.pin, matchedUnit: exact.unit } : {}),
        }) });
      });
      await page.goto(entryPoint === "sidebar" ? `${origin}/preview?address=${encodeURIComponent(building)}` : origin);
      let input;
      if (entryPoint === "home") input = page.getByTestId("input-address");
      else if (entryPoint === "closer") input = page.getByTestId("input-closer-address-home-bottom");
      else {
        if (width < 768) {
          const menu = page.getByTestId("button-mobile-menu-preview");
          if (await menu.count()) await menu.click();
        }
        await page.locator('[data-testid="button-new-analysis"]:visible').click();
        input = page.locator('[data-testid="input-address-search"]:visible');
      }
      // A different typed marketing label must not overwrite a chosen county unit.
      await input.fill(width === 1440 ? "2024 W Iowa" : "2024 W Iowa St Unit 2W");
      const chosen = page.getByRole("button").filter({ hasText: /2024 W Iowa St Unit 3A/i }).first();
      await chosen.waitFor({ timeout: 20000 });
      for (const option of options) {
        assert.ok(await page.getByRole("button").filter({ hasText: new RegExp(`2024 W Iowa St Unit ${option.unit}`, "i") }).count(), `${entryPoint} shows ${option.unit}`);
      }
      assert.equal(await page.getByTestId("condo-unit-picker").count(), 0);
      if (entryPoint === "home" && width === 1440) await page.screenshot({ path: "/tmp/inline-condo-desktop.png" });
      await chosen.click();
      await page.waitForURL(url => url.pathname === "/preview" && url.searchParams.get("address") === "2024 W Iowa St Unit 3A, Chicago, IL 60622");
      assert.equal(await page.getByTestId("condo-unit-picker").count(), 0, "no second confirmation");
      assert.deepEqual(errors, []);
      console.log(`PASS ${entryPoint} ${width}px: inline units, one selection, canonical unit retained`);
      await page.close();
    }
  }
  for (const mode of ["typed-exact", "non-condo", "unavailable", "missing-unit"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.route("**/api/geocoding/autocomplete?*", r => r.fulfill({
      contentType: "application/json", body: "[]",
    }));
    await page.route("**/api/geocoding/lookup", r => r.fulfill({
      contentType: "application/json", body: JSON.stringify({ formattedAddress: building, city: "chicago", lat: 41.89, lon: -87.67 }),
    }));
    await page.route("**/api/condo-units", r => r.fulfill({
      status: mode === "unavailable" ? 503 : 200,
      contentType: "application/json", body: JSON.stringify(mode === "non-condo" ? { applies: false } : {
        applies: true, unitCandidates: options,
        ...(mode === "typed-exact" ? { pin: options[0].pin, matchedUnit: "2B" } : {}),
      }),
    }));
    await page.goto(origin);
    const input = page.getByTestId("input-address");
    await input.fill(mode === "typed-exact" ? "2024 W Iowa St Unit 2B, Chicago, IL 60622" : building);
    await input.press("Enter");
    if (mode === "typed-exact" || mode === "non-condo") {
      await page.waitForURL(url => url.pathname === "/preview");
      assert.equal(new URL(page.url()).searchParams.get("address"), mode === "typed-exact" ? "2024 W Iowa St Unit 2B, Chicago, IL 60622" : building);
      assert.equal(await page.getByTestId("condo-unit-picker").count(), 0);
    } else {
      await page.getByTestId("condo-unit-picker").waitFor();
      assert.equal(new URL(page.url()).pathname, "/");
      assert.ok(await page.getByTestId("confirm-condo-unit").isDisabled());
      if (mode === "unavailable") await page.getByTestId("retry-condo-units").waitFor();
    }
    console.log(`PASS ${mode}`);
    await page.close();
  }
} finally { await browser.close(); }
