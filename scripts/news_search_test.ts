/**
 * Test of news from the AI provider's web search: what it finds, how alike repeated runs are, how long they take and what they cost.
 * Changes nothing on the site and saves nothing. Needs ANTHROPIC_API_KEY.  npx tsx scripts/news_search_test.ts [--runs 3] [--limit 8]
 */
import Anthropic from "@anthropic-ai/sdk";
import { parseAddresses } from "../shared/recordAddress";
import { addCost, areaQuestion, joinStories, neighborhoodsNear, noCost, placeStories, propertyQuestion, sameStory, searchNews, writeTakeaway, type Cost, type Finding, type NewsStory } from "../server/newsSearch";

const option = (name: string, fallback: number) => { const at = process.argv.indexOf(`--${name}`), n = Number(process.argv[at + 1]); return at > 0 && n > 0 ? n : fallback; };
const RUNS = option("runs", 3), LIMIT = option("limit", 8), AT_ONCE = 5;
const MODEL = process.env.REPORT_MODEL || "claude-sonnet-5";
/** Dollars per million tokens, input and output. An unlisted model is priced at the highest, so the spending limit still holds. */
const PRICES: Record<string, [number, number]> = { "claude-sonnet-5": [2, 10], "claude-sonnet-5-5": [2, 10], "claude-sonnet-5-6": [2, 10], "claude-sonnet-4-6": [3, 15], "claude-opus-5-5": [4, 20], "claude-opus-5-6": [4, 20], "claude-haiku-5-5": [0.5, 2.5] };
const [inPrice, outPrice] = PRICES[MODEL] ?? [10, 50];
const dollars = (c: Cost) => c.searches * 0.01 + ((c.input + c.cachedWrite * 1.25 + c.cachedRead * 0.1) * inPrice + c.output * outPrice) / 1e6;
const money = (n: number) => `$${n.toFixed(2)}`, seconds = (ms: number) => `${Math.round(ms / 1000)}s`;

const PROPERTIES = [
  { address: "522 N Claremont Ave", use: "Living here or renting it out" },
  { address: "1941 W Division St", use: "Opening a cafe" },
  { address: "1434 W Chicago Ave", use: "Opening a cafe" },
  { address: "544 E 79th St", use: "Opening a cafe" },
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
/** What the City has on file for the story's own address. */
async function cityRecord(story: NewsStory): Promise<string | null> {
  const a = story.address ? recordKey(story.address) : null;
  if (!a) return null;
  try {
    if (story.kind === "development") {
      const rows = await city("ydr8-5enu", { $select: "issue_date,permit_type", $where: `street_number='${a.lo}' and street_direction='${a.dir}' and street_name like '${quoted(a.name)}%' and permit_type like '%NEW CONSTRUCTION%' and issue_date > '2024-01-01'`, $order: "issue_date desc", $limit: "1" });
      return rows.length ? `new-construction permit issued ${rows[0].issue_date.slice(0, 10)}` : "no new-construction permit found at this address";
    }
    if (story.kind !== "opening" && story.kind !== "closing") return null;
    const rows = await city("r5kz-chrr", { $select: "doing_business_as_name,license_start_date,expiration_date,application_type", $where: `address like '${a.lo} ${a.dir} ${quoted(a.name)} %' and license_start_date > '2024-01-01'`, $order: "license_start_date desc", $limit: "1" });
    return rows.length ? `newest license there: ${rows[0].doing_business_as_name}, ${rows[0].application_type === "ISSUE" ? "new" : "renewal or change"}, started ${rows[0].license_start_date.slice(0, 10)}, runs to ${String(rows[0].expiration_date ?? "?").slice(0, 10)}` : "no license since 2024 at this address";
  } catch { return "City records could not be checked"; }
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
const range = Array.from({ length: RUNS }, (_, i) => i);
const line = (s: NewsStory) => `${s.miles != null ? `${s.miles.toFixed(1)} mi | ` : ""}${s.date} | ${s.kind}, ${s.status} | ${s.headline}${s.address ? ` | ${s.address}` : " | no address"}${s.homes ? ` | ${s.homes} homes` : ""} | ${s.sources.map((p) => p.name).join(", ")}${s.newsroom ? "" : " | NOT A NEWSROOM"}`;

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set here. Run this in the Replit Shell.");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 3 }), began = Date.now();
  console.log(`NEWS TEST | ${MODEL} | ${RUNS} runs | stops near ${money(LIMIT)} | usually takes a few minutes`);

  const places = await Promise.all(PROPERTIES.map(async (p) => {
    const at = await locate(p.address);
    if (!at) throw new Error(`Could not place ${p.address} on the map. Try again in a minute.`);
    const businesses = await licensedAt(p.address).catch(() => { console.log(`  ${p.address}: City licenses could not be checked, so no business names were searched.`); return []; });
    return { ...p, ...at, areas: neighborhoodsNear(at.lat, at.lon), businesses };
  }));
  const areas = Array.from(new Set(places.flatMap((p) => p.areas)));
  for (const p of places) console.log(`  ${p.address}: ${p.areas.join(", ")}${p.businesses.length ? ` | licensed there: ${p.businesses.join("; ")}` : ""}`);

  // Every search is separate and starts fresh, so a repeat shows how alike two runs really are.
  const asked = [...areas.map((area) => ({ name: area, question: areaQuestion(area), searches: 4 })), ...places.map((p) => ({ name: p.address, question: propertyQuestion(p.address, p.businesses), searches: 2 }))];
  const answers = await inTurn<Finding>(range.flatMap(() => asked.map((q) => async () => { const found = await searchNews(client, MODEL, q.question, q.searches); process.stdout.write("."); return found; })));
  const answer = (run: number, name: string) => answers[run * asked.length + asked.findIndex((q) => q.name === name)];
  console.log("\n\n=== EACH SEARCH: stories found per run | time | cost ===");
  for (const q of asked) console.log(`${q.name}: ${range.map((run) => { const a = answer(run, q.name); return !a ? "not run" : a.checked ? `${a.stories.length} | ${seconds(a.cost.ms)} | ${money(dollars(a.cost))}, ${a.cost.searches} searches` : `FAILED (${a.reason})`; }).join("  //  ")}`);
  const dropped = answers.flatMap((a) => a?.dropped ?? []);
  if (dropped.length) console.log(`Left out: ${dropped.length}. ${Array.from(new Set(dropped.map((d) => d.why))).map((why) => `${why}: ${dropped.filter((d) => d.why === why).length}`).join("; ")}`);

  await Promise.all(Array.from(new Set(answers.flatMap((a) => a?.stories ?? []).map((s) => s.address).filter(Boolean) as string[])).map(locate));
  const records = new Map<string, Promise<string | null>>();
  const record = (s: NewsStory) => { const key = `${s.kind}|${s.address}`; if (!records.has(key)) records.set(key, cityRecord(s)); return records.get(key)!; };

  for (const p of places) {
    console.log(`\n=== ${p.address} | ${p.use} ===`);
    const byRun = range.map((run) => {
      const own = answer(run, p.address), around = p.areas.map((a) => answer(run, a)), all = [own, ...around];
      const news = placeStories(p.address, p.lat, p.lon, own?.stories ?? [], joinStories(around.map((a) => a?.stories ?? [])), points);
      return { news, complete: all.every((a) => a?.checked) };
    });
    const wholeRuns = byRun.filter((r) => r.complete);
    if (wholeRuns.length < RUNS) console.log(`  ${RUNS - wholeRuns.length} run(s) had a search that did not finish; those are not compared.`);
    const repeats: number[] = [];
    for (const [title, part] of [["This property", "property"], ["Within 0.6 miles", "near"], ["Farther, or no address", "wider"]] as const) {
      const union = joinStories(byRun.map((r) => r.news[part])), rows = await Promise.all(union.map(async (s) => ({ s, n: wholeRuns.filter((r) => r.news[part].some((x) => sameStory(x, s))).length, rec: part === "wider" ? null : await record(s) })));
      console.log(`${title}: ${rows.length}`);
      for (const { s, n, rec } of rows.sort((a, b) => b.n - a.n || (a.s.miles ?? 99) - (b.s.miles ?? 99)).slice(0, part === "wider" ? 6 : 20)) console.log(`  [${n}/${wholeRuns.length}] ${line(s)}${rec ? ` | City: ${rec}` : ""}`);
      if (part !== "wider") repeats.push(...rows.map((r) => r.n));
    }
    if (repeats.length && wholeRuns.length > 1) console.log(`Same in every run: ${repeats.filter((n) => n === wholeRuns.length).length} of ${repeats.length} stories about or near this property`);
    const written = await inTurn(byRun.map((r) => async () => {
      const close = [...r.news.property, ...r.news.near].filter((s) => s.newsroom), picked = [...close, ...r.news.wider.filter((s) => s.newsroom).slice(0, 4)].slice(0, 14);
      const stories = await Promise.all(picked.map(async (s, i) => ({ id: i + 1, about: r.news.property.includes(s) ? "this building" : s.miles != null ? `${s.miles.toFixed(1)} miles away` : "somewhere in the area", headline: s.headline, summary: s.summary, kind: s.kind, status: s.status, date: s.date, address: s.address, homes: s.homes, cityRecord: await record(s) })));
      const homes = close.filter((s) => s.kind === "development" && s.homes).reduce((sum, s) => sum + s.homes!, 0);
      return writeTakeaway(client, MODEL, { address: p.address, use: p.use, stories, totals: { homesInProjectsWithinPoint6Miles: homes } });
    }));
    written.forEach((w, i) => console.log(`Takeaway ${i + 1}${byRun[i].complete ? "" : " (from a run that did not finish)"}: ${w?.takeaway ? `${w.takeaway.headline} ${w.takeaway.text} [${w.takeaway.stories.length} stories, ${seconds(w.cost.ms)}, ${money(dollars(w.cost))}]` : `NONE (${w?.reason ?? "spending limit reached"})`}`));
  }

  const ran = answers.filter(Boolean) as Finding[], areaCosts = areas.flatMap((a) => range.map((run) => answer(run, a))).filter(Boolean) as Finding[];
  console.log(`\n=== TOTAL ===\nCost ${money(dollars(total))}${PRICES[MODEL] ? "" : " or less (this model's price is not on file)"} | ${total.searches} searches | finished in ${seconds(Date.now() - began)}`);
  if (areaCosts.length) console.log(`One neighborhood, shared by everyone: about ${money(areaCosts.reduce((sum, a) => sum + dollars(a.cost), 0) / areaCosts.length)}`);
  console.log(`Failed searches: ${ran.filter((a) => !a.checked).length} of ${ran.length}${skipped ? ` | Not run because of the spending limit: ${skipped}` : ""}`);
  if (!PRICES[MODEL]) console.log(`Model used: ${MODEL}`);
}
main().then(() => process.exit(0), (err) => { console.error(`\nThe test stopped: ${err?.message ?? err}`); process.exit(1); });
