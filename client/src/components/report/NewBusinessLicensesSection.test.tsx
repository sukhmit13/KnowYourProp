import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { NewBusiness, NewBusinesses } from "@shared/newBusinesses";
import { NewBusinessLicensesSection } from "./NewBusinessLicensesSection";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

const one = (over: Partial<NewBusiness>): NewBusiness => ({ name: "Test Cafe", address: "100 N Main St", lat: 41.88, lon: -87.63, distanceMi: 0.25, category: "Restaurants & cafes", does: ["Coffee"], licenses: ["Retail Food Establishment"],
  licensed: "2026-03-01", kind: "newLocation", before: null, sharedWith: 0, movedHere: false, mainStreet: null, ...over });
const year = (y: number) => ({ year: y, newLocation: 4, replaced: 2, unclear: 1, ended: y === 2026 ? null : 3, licensed: y === 2026 ? null : y === 2019 ? 50 : 40, types: { Shops: 3, Auto: 1 } });
const data: NewBusinesses = { radiusMi: 1, checkedAt: "2026-12-26T00:00:00.000Z", from: "2025-12-26", to: "2026-12-26",
  businesses: [one({}), one({ name: "New Bar", kind: "replaced", before: { name: "Old Bar", ended: "2026-01-15" } }), one({ name: "Suite Co", kind: "unclear", sharedWith: 3 })],
  existing: [], years: { half: [year(2019), year(2026)], mile: [year(2019), year(2026)] },
  streets: { half: [], mile: [{ name: "Chicago Ave", years: [year(2019), year(2025), year(2026)] }] },
neighborhoods: { checkedAt: "2026-12-20T00:00:00.000Z", community: { name: "West Town", years: [year(2019), year(2025), year(2026)] }, parts: [{ name: "Rest of West Town", here: true, years: [year(2019), year(2025), year(2026)] }, { name: "Wicker Park", here: false, years: [year(2019), year(2025), year(2026)] }], nearby: [{ name: "West Loop, Near West Side", half: false, years: [year(2019), year(2025), year(2026)] }] } };
const render = (props: Partial<React.ComponentProps<typeof NewBusinessLicensesSection>>) => renderToStaticMarkup(<NewBusinessLicensesSection isLoading={false} isError={false} {...props} />);

test("new locations, replacements and shared addresses are three separate counts", () => {
  const html = render({ data });
  assert.match(html, /<div class="bv">1<\/div><div><div class="bl">New locations/);
  assert.match(html, /<div class="bv">1<\/div><div><div class="bl">Replaced another business/);
  assert.match(html, /<div class="bv">1<\/div><div><div class="bl">Shared address/);
  assert.match(html, /Before: Old Bar, license ended Jan 15, 2026/);
  assert.match(html, /3 others licensed at this address/);
});

test("the name links to Google once and an unsettled year shows a dash, not a zero", () => {
  const html = render({ data: { ...data, businesses: [one({})] } });
  assert.equal(html.match(/google\.com\/maps/g)?.length, 1);
  assert.match(html, /<a class="nm"[^>]*><b>Test Cafe<\/b>/);
  assert.match(html, /Licenses ended, not renewed<\/td><td>3<\/td><td>—<\/td>/);
});

test("the neighborhood and main streets show 2019 against the last settled year, recent years and types", () => {
  const html = render({ data });
  assert.match(html, /All of West Town<\/td><td>50<\/td><td>40<\/td><td>-20%<\/td>.*?Shops 6, Auto 2/);
  assert.match(html, /Rest of West Town · this address<.*Wicker Park</);
  assert.match(html, /Outside West Town, within 1 mile \(1\)/);
  assert.match(html, /Chicago Ave<\/td><td>50/);
  assert.match(render({ data: { ...data, neighborhoods: null } }), /Neighborhood counts could not be loaded/);
});

test("loading, could not be checked and none found are three different messages", () => {
  assert.match(render({ isLoading: true }), /kyp-biz-loading/);
  assert.match(render({ isError: true }), /could not be checked/);
  assert.match(render({ data: { ...data, businesses: [] } }), /None found within 1 mile/);
});
