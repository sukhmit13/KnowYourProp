/**
 * Second news test: City records pick what is nearby, then news is searched for those addresses and names. Scores itself against stories known to exist.
 * Changes nothing on the site. Needs ANTHROPIC_API_KEY and DATABASE_URL.  npx tsx scripts/news_search_test.ts [--limit 6]
 */
import Anthropic from "@anthropic-ai/sdk";
import { parseAddresses } from "../shared/recordAddress";
import { addCost, atSame, neighborhoodsNear, noCost, propertyQuestion, searchNews, type Cost, type Finding, type NewsStory } from "../server/newsSearch";
import { arrange, gapQuestion, pickLeads, plainAddress, searchLead, takeawayFacts, writeNearbyTakeaway, type CheckedStory, type Lead } from "../server/nearbyNews";
import { getNearbyProjects } from "../server/nearbyProjects";
import { getNewBusinesses } from "../server/newBusinesses";
import { mainStreetAt } from "../server/mainStreets";
import { milesBetween } from "../server/zoningCases/store";

const option = (name: string, fallback: number) => { const at = process.argv.indexOf(`--${name}`), n = Number(process.argv[at + 1]); return at > 0 && n > 0 ? n : fallback; };
const LIMIT = option("limit", 6), AT_ONCE = 6;
const MODEL = process.env.REPORT_MODEL || "claude-sonnet-5";
/** Dollars per million tokens, input and output. An unlisted model is priced at the highest, so the spending limit still holds. */
const PRICES: Record<string, [number, number]> = { "claude-sonnet-5": [2, 10], "claude-sonnet-5-5": [2, 10], "claude-sonnet-5-6": [2, 10], "claude-sonnet-4-6": [3, 15], "claude-opus-5-5": [4, 20], "claude-opus-5-6": [4, 20], "claude-haiku-5-5": [0.5, 2.5] };
const [inPrice, outPrice] = PRICES[MODEL] ?? [10, 50];
const dollars = (c: Cost) => c.searches * 0.01 + ((c.input + c.cachedWrite * 1.25 + c.cachedRead * 0.1) * inPrice + c.output * outPrice) / 1e6;
const money = (n: number) => `$${n.toFixed(2)}`, seconds = (ms: number) => `${Math.round(ms / 1000)}s`;

/** Known: stories within 0.6 miles from the past year, found by hand on December 26, 2026. Repeat: searched twice, to see how alike two runs are. */
const PROPERTIES = [
  { address: "522 N Claremont Ave", use: "Living here or renting it out", type: null, repeat: true, known: ["2323 W Grand Ave", "2315 W Grand Ave", "2121 W Grand Ave", "2652 W Chicago Ave", "2541 W Walton St", "820 N Damen Ave"] },
  { address: "1941 W Division St", use: "Opening a cafe", type: "Restaurants & cafes", repeat: false, known: ["1819 W Division St", "1804 W Division St", "1742 W Division St", "820 N Damen Ave", "1711 W Chicago Ave", "1857 W Chicago Ave"] },
  { address: "1434 W Chicago Ave", use: "Opening a cafe", type: "Restaurants & cafes", repeat: false, known: ["1434 W Chicago Ave"] },
  { address: "544 E 79th St", use: "Opening a cafe", type: "Restaurants & cafes", repeat: true, known: ["433 E 79th St", "522 E 79th St"] },
];

async function getJson(url: string): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    try { const res = await fetch(url, { signal: AbortSignal.timeout(15_000) }); if (!res.ok) throw new Error(`HTTP ${res.status}`); return await res.json(); }
    catch (err) { if (attempt === 2) throw err; }
  }
}
const points = new Map<string, { lat: number; lon: number }>();
/** The Census Bureau's free address finder. Its answer must be in Chicago. */
async function locate(address: string) {
  if (points.has(address)) return points.get(address)!;
  const body = await getJson(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(`${address.replace(/[–—]/g, "-").replace(/^(\d+)-\d+/, "$1")}, Chicago, IL`)}`).catch(() => null);
  const match = body?.result?.addressMatches?.find((m: any) => /, CHICAGO, IL/i.test(m.matchedAddress));
  const point = match ? { lat: match.coordinates.y, lon: match.coordinates.x } : null;
  if (point) points.set(address, point);
  return point;
}
const city = (dataset: string, query: Record<string, string>) => getJson(`https://data.cityofchicago.org/resource/${dataset}.json?${new URLSearchParams(query)}`);
const quoted = (v: string) => v.replace(/'/g, "''");
const recordKey = (address: string) => { const a = parseAddresses(address)[0]; return a?.dir ? a : null; };

/** Names of the businesses licensed at an address now. Home businesses are left out. */
async function licensedAt(address: string): Promise<string[]> {
  const a = recordKey(address);
  if (!a) return [];
  const rows = await city("r5kz-chrr", { $select: "doing_business_as_name,license_description,business_activity", $where: `address like '${a.lo} ${a.dir} ${quoted(a.name)} %' and expiration_date > '${new Date(Date.now() - 180 * 86_400_000).toISOString().slice(0, 10)}'`, $limit: "50" });
  return Array.from(new Set<string>(rows.filter((r: any) => !/home/i.test(`${r.license_description} ${r.business_activity}`)).map((r: any) => r.doing_business_as_name).filter(Boolean))).slice(0, 5);
}
/** Runs jobs a few at a time and stops starting new ones once the spending limit is reached. */
let total = noCost(), skipped = 0;
async function inTurn<T>(jobs: (() => Promise<{ cost: Cost } & T>)[]): Promise<(({ cost: Cost } & T) | null)[]> {
  const out: (({ cost: Cost } & T) | null)[] = jobs.map(() => null);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, jobs.length) }, async () => {
    while (next < jobs.length) {
      const i = next++;
      if (dollars(total) >= LIMIT) { skipped++; continue; }
      out[i] = await jobs[i]();
      total = addCost(total, out[i]!.cost);
    }
  }));
  return out;
}
const line = (s: NewsStory & Partial<CheckedStory>) => `${s.miles != null ? `${s.miles.toFixed(1)} mi | ` : ""}${s.date} | ${s.kind}, ${s.status} | ${s.headline}${s.address ? ` | ${s.address}` : " | no address"}${s.homes ? ` | ${s.homes} homes` : ""} | ${s.sources.map((p) => p.name).join(", ")}${s.newsroom ? "" : " | NOT A NEWSROOM"}${s.corrected?.length ? ` | CITY CORRECTED: ${s.corrected.join("; ")}` : ""}`;

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set here. Run this in the Replit Shell.");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 3 }), began = Date.now(), since = new Date(began - 365 * 86_400_000).toISOString().slice(0, 10), today = new Date(began).toISOString().slice(0, 10);
  console.log(`NEWS TEST 2 | City records first | ${MODEL} | stops near ${money(LIMIT)} | usually takes a few minutes`);

  const places = await Promise.all(PROPERTIES.map(async (p) => {
    const at = await locate(p.address);
    if (!at) throw new Error(`Could not place ${p.address} on the map. Try again in a minute.`);
    const started = Date.now();
    const [projects, opened, here] = await Promise.all([getNearbyProjects(at.lat, at.lon), getNewBusinesses(at.lat, at.lon), licensedAt(p.address).catch(() => { console.log(`  ${p.address}: City licenses could not be checked, so no business names were searched.`); return [] as string[]; })]);
    const notes = Object.entries(projects.sources).filter(([, state]) => state !== "ok").map(([name, state]) => `${name} ${state}`);
    console.log(`  ${p.address}: City records in ${seconds(Date.now() - started)}, ${projects.projects.length} projects and ${opened.businesses.length} new businesses within a mile${notes.length ? ` | ${notes.join(", ")}` : ""}`);
    return { ...p, ...at, areas: neighborhoodsNear(at.lat, at.lon), here, records: [...projects.projects.map((x) => x.address), ...opened.businesses.map((x) => x.address)], leads: pickLeads(projects.projects, opened.businesses, since, p.type) };
  }));

  // One search per place and neighborhood, shared by every report that needs it, as it would be on the site.
  type Ask = { key: string; run: () => Promise<Finding> };
  const keyOf = (l: Lead) => `${l.what}|${plainAddress(l.address)}`, asks = new Map<string, Ask>(), again = new Map<string, Ask>();
  for (const p of places) for (const ask of [
    { key: p.address, run: () => searchNews(client, MODEL, propertyQuestion(p.address, p.here), 2) },
    ...p.leads.map((l) => ({ key: keyOf(l), run: () => searchLead(client, MODEL, l) })),
    ...p.areas.map((a) => ({ key: `area|${a}`, run: () => searchNews(client, MODEL, gapQuestion(a), 4) })),
  ]) { asks.set(ask.key, ask); if (p.repeat) again.set(ask.key, ask); }
  const list = [...Array.from(asks.values()), ...Array.from(again.values())];
  console.log(`${list.length} searches, one dot each:`);
  const done = await inTurn<Finding>(list.map((a) => async () => { const found = await a.run(); process.stdout.write("."); return found; }));
  const answers = [new Map(Array.from(asks.keys()).map((k, i) => [k, done[i]])), new Map(Array.from(again.keys()).map((k, i) => [k, done[asks.size + i]]))];
  const groups: [string, (key: string) => boolean][] = [["One project", (k) => k.startsWith("project|")], ["One business", (k) => k.startsWith("business|")], ["One neighborhood", (k) => k.startsWith("area|")], ["One property", (k) => !k.includes("|")]];
  console.log("\n\n=== EACH KIND OF SEARCH ===");
  for (const [name, is] of groups) {
    const ran = list.map((a, i) => ({ key: a.key, f: done[i] })).filter((x) => is(x.key) && x.f) as { key: string; f: Finding }[];
    if (ran.length) console.log(`${name}: ${ran.filter((x) => x.f.stories.length).length} of ${ran.length} found news | about ${money(ran.reduce((n, x) => n + dollars(x.f.cost), 0) / ran.length)} and ${seconds(ran.reduce((n, x) => n + x.f.cost.ms, 0) / ran.length)} each | failed ${ran.filter((x) => !x.f.checked).length}${ran.find((x) => !x.f.checked) ? ` (${ran.find((x) => !x.f.checked)!.f.reason})` : ""}`);
  }
  await Promise.all(Array.from(new Set(done.flatMap((a) => a?.stories ?? []).map((s) => s.address).filter(Boolean) as string[])).map(locate));

  let inNews = 0, onSite = 0, knownCount = 0;
  for (const p of places) {
    console.log(`\n=== ${p.address} | ${p.use} ===`);
    const milesTo = (address: string) => { const at = points.get(address); return at ? milesBetween(p.lat, p.lon, at.lat, at.lon) : null; };
    const built = (answers.slice(0, p.repeat ? 2 : 1)).map((from) => arrange(p.address, from.get(p.address)?.stories ?? [], p.leads.flatMap((l) => (from.get(keyOf(l))?.stories ?? []) as CheckedStory[]), p.leads, p.areas.flatMap((a) => from.get(`area|${a}`)?.stories ?? []), milesTo, (a) => mainStreetAt(a)));
    const news = built[0], close = [...news.property, ...news.near];
    console.log("Picked from City records:");
    for (const l of p.leads) console.log(`  ${l.miles.toFixed(2)} mi | ${l.name ?? "project"} | ${plainAddress(l.address)}${l.homes ? ` | ${l.homes} homes` : ""} | ${l.status} ${l.date?.slice(0, 10)} | ${answers[0].get(keyOf(l))?.checked ? `${answers[0].get(keyOf(l))!.stories.length} stories` : "search did not finish"}`);
    for (const [title, part] of [["News on this property", news.property], ["News within reach", news.near], ["Rest of the neighborhood", news.area.slice(0, 5)]] as const) { console.log(`${title}: ${part.length}`); for (const s of part) console.log(`  ${line(s)}`); }
    for (const known of p.known) {
      const story = close.some((s) => s.address && atSame(s.address, known)), record = p.records.some((a) => atSame(a, known));
      knownCount++; if (story) inNews++; if (story || record) onSite++;
      console.log(`  Known: ${known} | news ${story ? "FOUND" : "missed"} | City records ${record ? "yes" : "no"}`);
    }
    if (built[1]) { const second = [...built[1].property, ...built[1].near], both = close.filter((s) => second.some((x) => x.address && s.address && atSame(x.address, s.address))).length; console.log(`Second run: ${both} the same, ${close.length - both} only in the first, ${second.length - both} only in the second`); }
    const written = (await inTurn(built.map((b) => () => writeNearbyTakeaway(client, MODEL, takeawayFacts(p.address, p.use, b, p.leads, today)))));
    written.forEach((w, i) => console.log(`Takeaway ${i + 1}: ${w?.takeaway ? `${w.takeaway.headline} ${w.takeaway.text} [${w.takeaway.items.length} items, ${seconds(w.cost.ms)}, ${money(dollars(w.cost))}]` : `NONE (${w?.reason ?? "spending limit reached"})`}`));
    const own = [p.address, ...p.leads.map(keyOf), ...p.areas.map((a) => `area|${a}`)].map((k) => answers[0].get(k)).filter(Boolean) as Finding[];
    console.log(`First report here would cost about ${money(own.reduce((n, f) => n + dollars(f.cost), 0) + dollars(written[0]?.cost ?? noCost()))} with nothing saved yet`);
  }
  console.log(`\n=== TOTAL ===\nKnown stories: ${inNews} of ${knownCount} found in the news (last test: 6 of 15) | ${onSite} of ${knownCount} found in the news or City records\nCost ${money(dollars(total))}${PRICES[MODEL] ? "" : " or less (this model's price is not on file)"} | ${total.searches} searches | finished in ${seconds(Date.now() - began)}${skipped ? ` | Not run because of the spending limit: ${skipped}` : ""}`);
}
main().then(() => process.exit(0), (err) => { console.error(`\nThe test stopped: ${err?.message ?? err}`); process.exit(1); });
