import assert from "node:assert/strict";
import test from "node:test";
import { keepSupported, numberEvidence, sentences, unsupported, untraced } from "./insightProvenance";
import { addFinding, nearbySalesEvidence, renovatedNearby, renovatedNearbyEvidence, renovatedNearbyFinding } from "./renovatedNearby";
import { renderInsightReport, type InsightReportContent } from "./insightReportTemplate";

// An invented property. None of these addresses, people or prices are real records.
const evidence = `ADDRESS: 1200 N Example Ave
ZONING CODE: RS-3

PROPERTY TAX DATA:
  Annual Tax Amount: $2,913.88 ($243/month)
  Recent Years: 2025: $2,913.88, 2024: $2,801.10

DOCUMENTED WORK TIMELINE (building scope):
[{"permitType":"PERMIT - ELECTRIC WIRING","issueDate":"2004-06-14","estimatedCost":1200}]

RECORDED PROPERTY PROFESSIONALS:
{"places":["Blue Pretend Cafe","Hammer & Fable"],"groups":[{"entries":[{"name":"JORDAN Q SAMPLE","role":"Tax appeal attorney","year":2023}]}]}

SUBJECT LISTING SNAPSHOT (listing claims, not county facts):
{"listPrice":750000,"bedrooms":4,"listedDate":"2026-08-21"}

NEARBY COMPETITORS (Google Places): [EXTRACTION FAILED — 99 were not read]

NEARBY SALES (16 recorded sales within 0.75 miles in the last 18 months, close to this one in size):
  Typical price: $790,000
  Typical price per sq ft: $522`;
const { text, sections } = numberEvidence(evidence);
const id = (label: string) => sections.find((s) => s.label === label)!.id;
const missing = (words: string, ...from: string[]) => untraced(words, sections, new Set(from)).map((m) => m.raw);

test("every section gets a number, and a failed lookup cannot be cited", () => {
  assert.equal(sections.length, 6);
  assert.ok(text.startsWith("[S1] ADDRESS:"));
  assert.ok(!text.includes("] NEARBY COMPETITORS"));
  assert.deepEqual(sections.map((s) => s.label), ["Parcel & Building", "Property Taxes", "Permits & Violations", "Professional Record", "Active Listing", "Nearby Sales"]);
});

test("figures pass only as the report states them, or rounded as far as they show", () => {
  const tax = id("Property Taxes"), listing = id("Active Listing");
  assert.deepEqual(missing("The seller paid $2,914 for 2025, or about $2,900.", tax), []);
  assert.deepEqual(missing("It was listed for $750K on August 21, 2026.", listing), []);
  assert.deepEqual(missing("It was listed for $0.75 million in Aug 2026 with four bedrooms.", listing), []);
  assert.deepEqual(missing("The seller paid $3,914.", tax), ["$3,914"]);
  assert.deepEqual(missing("It was listed for $765K on August 22, 2026 with five bedrooms.", listing), ["August 22, 2026", "$765K", "five"]);
  assert.deepEqual(missing("Prices rose 12%.", listing), ["12%"]);
});

test("an exact figure from another section adds that section as a source; a small count does not", () => {
  const cited = new Set([id("Property Taxes")]);
  assert.deepEqual(untraced("The asking price is $750,000.", sections, cited), []);
  assert.ok(cited.has(id("Active Listing")));
  assert.deepEqual(missing("It has 4 bedrooms.", id("Property Taxes")), ["4"]);
});

test("another home, or a person, that is not in the report is caught", () => {
  const all = sections.map((s) => s.id);
  assert.deepEqual(missing("The home at 1200 N Example Ave is zoned RS-3.", ...all), []);
  assert.deepEqual(missing("The house at 1244 N. Example Ave. sold recently.", ...all), ["1244 N. Example Ave."]);
  assert.deepEqual(missing("Tax attorney Jordan Q. Sample filed the appeal.", ...all), []);
  assert.deepEqual(missing("Tax attorney Casey Invented filed the appeal.", ...all), ["Casey Invented"]);
  assert.deepEqual(missing("Blue Pretend Cafe and Hammer & Fable are close by.", ...all), []);
  assert.deepEqual(missing("Hammer and the Goat is close by.", ...all), ["Hammer and the Goat"]);
  assert.deepEqual(missing("The lot is zoned RT-4.", ...all), ["RT-4"]);
  assert.deepEqual(missing("Ask the Cook County Assessor and the Zoning Department.", ...all), []);
});

test("sentences are not split at an initial or a street abbreviation", () => {
  assert.deepEqual(sentences("See 1200 N. Example Ave. today. It sold."), ["See 1200 N. Example Ave. today.", "It sold."]);
});

const finding = (body: string, from: string[], title = "The Tax Bill Will Change") => ({ status: "yellow" as const, title, body, from });
const draft = (findings: InsightReportContent["findings"]): InsightReportContent => ({
  property_line: "Zoned RS-3 · Built 1897", our_take: { headline: "The Price Leaves Little Room", body: "It was listed for $750,000. Similar homes average $612,000." },
  metadata: { last_sold: { value: "$80,000", date: "1994" }, zoning: { value: "RS-3" }, property_taxes: { value: "$2,914", year: "2025" }, title_status: { value: "Not confirmed", flagged: false }, landmark: { value: "Not designated" } },
  findings, steps: [{ title: "Ask Your Lender", body: "Have them use the full tax bill." }, { title: "Price the Work", body: "Budget $88,000 for it." }, { title: "Read the Listing", body: "Compare the bedrooms." }],
  sources: "Zillow and the MLS.",
});

test("what the report does not hold is taken out, and the sources are the site's own", () => {
  const made = draft([
    finding("The bill was $2,914 for 2025. Taxes will rise by $6,400.", [id("Property Taxes")]),
    finding("Comparable homes sell fast.", [], "No Source Given"),
    finding("The home was rebuilt.", [id("Permits & Violations")], "A $300,000 Rebuild"),
  ]);
  assert.ok(unsupported(made, sections).some((p) => p.includes("$6,400")));
  const { content, removed } = keepSupported(made, sections);
  assert.deepEqual(content.findings.map((f) => [f.body, f.sources]), [["The bill was $2,914 for 2025.", ["Property Taxes"]]]);
  assert.equal(content.our_take.body, "It was listed for $750,000.");
  assert.equal(content.property_line, "Zoned RS-3");
  assert.deepEqual([content.metadata.last_sold.value, content.metadata.last_sold.date, content.metadata.property_taxes.value], ["Not confirmed", null, "$2,914"]);
  assert.deepEqual(content.steps.map((s) => s.title), ["Ask Your Lender", "Read the Listing"]);
  assert.ok(!content.sources.includes("Zillow"));
  assert.ok(removed.length >= 7);
  const html = renderInsightReport("1200 N Example Ave", "December 27, 2026", content);
  assert.ok(html.includes("From: Property Taxes"));
  assert.ok(!html.includes("$6,400") && !html.includes("$612,000"));
});

const sale = (over = {}) => ({
  pin: "1", address: "1244 N Example Ave", salePrice: 575000, saleDate: "2025-09-12", sqft: 1452, distanceMiles: 0.24, alike: true, kind: null, advertised: true, other: null,
  permits: [{ type: "Renovation", date: "2026-10-02", cost: 200000 }], ...over,
}) as any;
const comps = (...comparables: any[]) => ({ comparables, marketAnalysis: { medianSalePrice: 790000, medianPricePerSqft: 522, priceRange: null, basedOnComps: 16, basis: "size" }, searchParams: { radiusMiles: 0.75, monthsBack: 18 } }) as any;
const now = new Date("2026-12-27T00:00:00Z");
const base = { propertyClass: "205", permits: [], listing: { status: "unknown", listPrice: 750000 }, now };

test("the site picks the renovated home nearby and does the sums", () => {
  const r = renovatedNearby({ ...base, comps: comps(sale({ permits: [] }), sale()) })!;
  assert.deepEqual([r.total, r.price, r.examples, r.listed], [775000, { amount: 750000, basis: "lastAsking", withWork: 950000 }, 1, 2]);
  const card = renovatedNearbyFinding(r);
  assert.equal(card.body, "1244 N Example Ave sold for $575,000 in Sep 2025, then got a $200,000 renovation permit. The same work on top of the last asking price here comes to $950,000. It's one example, so price the work this home needs before you offer.");
  assert.ok(card.title.length <= 110 && card.body.length <= 270);
  assert.ok(!renovatedNearbyEvidence(r).includes("Example Ave"), "the model never sees the other home's address");
  assert.ok(nearbySalesEvidence(comps(sale()))!.includes("$790,000"));
});

test("no finding without a true match", () => {
  const none = (over: object, ...sales: any[]) => assert.equal(renovatedNearby({ ...base, comps: comps(...sales), ...over }), null);
  none({}, sale({ permits: [{ type: "Renovation", date: "2024-10-02", cost: 200000 }] })); // work the seller did
  none({}, sale({ permits: [{ type: "Renovation", date: "2026-10-02", cost: null }] }));
  none({}, sale({ permits: [{ type: "Renovation", date: "2026-10-02", cost: 8000 }] }));
  none({}, sale({ permits: [{ type: "New Construction", date: "2026-10-02", cost: 900000 }] }));
  none({}, sale({ kind: "Foreclosure or court sale" }));
  none({}, sale({ advertised: false }));
  none({}, sale({ alike: false }));
  none({}, sale({ permits: null }));
  none({ propertyClass: "299" }, sale());
  none({ permits: null }, sale());
  none({ permits: [{ permitType: "PERMIT - RENOVATION/ALTERATION", issueDate: "2022-01-05", estimatedCost: 180000 }] }, sale());
  assert.equal(renovatedNearby({ ...base, comps: comps(sale()), listing: { status: "sold", listPrice: 750000 } })!.price, null);
  assert.equal(renovatedNearby({ ...base, comps: comps(sale()), buyerPrice: 600000 })!.price!.withWork, 800000);
});

test("the site's finding goes second and is named in the sources", () => {
  const { content } = keepSupported(draft([finding("The bill was $2,914.", [id("Property Taxes")])]), sections);
  const done = addFinding(content, renovatedNearbyFinding(renovatedNearby({ ...base, comps: comps(sale()) })!));
  assert.match(done.findings[1].title, /\$775,000/);
  assert.match(done.sources, /Property Taxes, Nearby Sales/);
  assert.equal(addFinding(content, null), content);
});
