import * as cheerio from "cheerio";
import { cityAddress } from "./permits";
import { recent } from "./sharedCache";
import type { StateTank, StateTankRecord } from "../shared/environmentHistory";

/**
 * The State Fire Marshal's public tank search. It is the current list; the City stopped updating its own. It also
 * names owners. Those are never read. A new address costs a search, a page for each match and a page for each tank
 * still in the ground, and the answer is shared from then on.
 */
export const STATE_TANKS = "https://webapps.sfm.illinois.gov/USTSearch";
const HEADERS = { "User-Agent": "property-report-site/1.0" };
type Spot = NonNullable<ReturnType<typeof cityAddress>>;

async function page(url: string, init: RequestInit = {}): Promise<{ html: string; url: string; cookies: string }> {
  const res = await fetch(url, { ...init, headers: { ...HEADERS, ...init.headers }, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`State tank search: HTTP ${res.status}`);
  return { html: await res.text(), url: res.url, cookies: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
}
const clean = (text: string) => text.replace(/\s+/g, " ").trim();
/** "4/16/1977" as "1977-04-16". The State fills unknown dates with 1/1/1900 or leaves them blank. */
const iso = (text: string): string | null => {
  const m = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m && Number(m[3]) >= 1910 ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
};

/** The State's addresses are typed by hand: "5600-16 S. Western Avenue", "6801 North Western". Without a direction it is only a maybe. */
export function stateAddressIs(text: string, spots: Spot[]): "yes" | "maybe" | "no" {
  const said = text.toUpperCase().replace(/\./g, " ").replace(/\b(NORTH|SOUTH|EAST|WEST)\b(?=\s+\w)/g, (w) => w[0]).replace(/\s+/g, " ");
  let best: "yes" | "maybe" | "no" = "no";
  for (const at of spots) for (const name of at.names) {
    const street = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const m of Array.from(said.matchAll(new RegExp(`(\\d{1,5})(?:\\s?-\\s?(\\d{1,5}))?\\s+(?:([NSEW])\\s+)?${street}(?![A-Z])\\s*(ST|AVE|AVENUE|STREET|PL|PLACE|BLVD|RD|ROAD|DR|CT)?`, "g")))) {
      const from = Number(m[1]), to = m[2] ? Number(m[2].length < m[1].length ? m[1].slice(0, -m[2].length) + m[2] : m[2]) : from, n = Number(at.number);
      if (n < from || n > Math.max(from, to) || (n - from) % 2 || (m[3] && m[3] !== at.direction)) continue;
      const type = m[4]?.replace("AVENUE", "AVE").replace("STREET", "ST").replace("PLACE", "PL").replace("ROAD", "RD");
      if (type && at.type && type !== at.type && [type, at.type].includes("PL")) continue;
      if (m[3]) return "yes";
      best = "maybe";
    }
  }
  return best;
}

const statusOf = (said: string): StateTank["status"] => /REMOVED/i.test(said) ? "removed" : /ABANDON/i.test(said) ? "filled" : /CURRENTLY IN USE/i.test(said) ? "use" : /NOT INSTALLED/i.test(said) ? "never" : /OUT OF SERVICE|CONDEMNED/i.test(said) ? "out" : "unclear";

export function readFacility(html: string, id: string): { record: StateTankRecord; address: string; parcel: string; pages: (string | null)[] } {
  const $ = cheerio.load(html);
  $("script,style").remove();
  const text = clean($("body").text());
  if (!/Facility Number:/.test(text)) throw new Error("State tank search: unreadable facility page");
  const field = (name: string, next: string) => text.match(new RegExp(`${name}:\\s*(.*?)\\s*${next}:`))?.[1] ?? "";
  const table = $("table").filter((_, t) => /Tank Number/.test($(t).find("thead").text())).first();
  const rows = table.find("tbody tr").toArray().map((row) => {
    const cells = $(row).children().toArray().map((c) => clean($(c).text()));
    const page = $(row).find("a[href*='Tank.aspx']").attr("href")?.match(/ID=(\d+)/)?.[1] ?? null;
    const tank: StateTank = { gallons: Number(cells[1]?.replace(/\D/g, "")) || null, product: cells[2] || null, status: statusOf(cells[3] ?? ""), gone: iso(cells[7] ?? ""), installed: null, walls: null, tested: null, failed: false };
    return { page, tank };
  }).filter((r) => r.tank.status !== "never");
  const notices = $("h2").filter((_, h) => /Notice of Violations/i.test($(h).text())).first().parent().text();
  return {
    pages: rows.map((r) => r.page), address: field("Address", "County"), parcel: field("Property Parcel", "Facility Type").replace(/\D/g, ""),
    record: { id, tagExpires: iso(field("Green Tag Expire Date", "MFD Type")), violations: !!notices && !/No Notice of Violations Found/i.test(notices), tanks: rows.map((r) => r.tank) },
  };
}
/** The tank's own page: when it went in, how it is built and its latest passing test. */
export function readTankPage(html: string): Pick<StateTank, "installed" | "walls" | "tested" | "failed"> {
  const $ = cheerio.load(html);
  $("script,style").remove();
  const text = clean($("body").text());
  const rows = $("table").filter((_, t) => /Last Passing Test Date/.test($(t).find("thead").text())).first().find("tbody tr").toArray().map((r) => $(r).children().toArray().map((c) => clean($(c).text())));
  const build = rows.filter((r) => /^Tank$/i.test(r[0] ?? "")).map((r) => r[1]).join(" ");
  const passed = rows.map((r) => iso(r[3] ?? "")).filter((d): d is string => !!d).sort();
  return {
    installed: iso(text.match(/Install Date:\s*(.*?)\s*Last Used Date:/)?.[1] ?? ""), walls: /double/i.test(build) ? "double" : /single/i.test(build) ? "single" : null,
    tested: passed[passed.length - 1] ?? null, failed: rows.some((r) => { const bad = iso(r[5] ?? ""), good = iso(r[3] ?? ""); return !!bad && (!good || bad > good); }),
  };
}

const search = (text: string) => recent(["state-tanks", text], async () => {
  const first = await page(`${STATE_TANKS}/`), $ = cheerio.load(first.html), form = new URLSearchParams();
  $("input[type=hidden]").each((_, e) => { form.set($(e).attr("name")!, $(e).attr("value") ?? ""); });
  $("select:not([multiple])").each((_, e) => { form.set($(e).attr("name")!, $(e).find("option[selected]").attr("value") ?? $(e).find("option").first().attr("value") ?? ""); });
  // The page starts on active sites only. With no status picked it returns closed ones too, which is where old tanks are.
  form.set("ctl00$MainContent$FacilityAddressTextBox", text);
  form.set("ctl00$MainContent$FacilityCityTextBox", "Chicago");
  form.set("ctl00$MainContent$SearchButton", "Search");
  const found = await page(`${STATE_TANKS}/`, { method: "POST", headers: { cookie: first.cookies, "content-type": "application/x-www-form-urlencoded" }, body: form });
  return readResults(found.html, found.url);
});
/** One match opens the site's own page instead of a list. */
export function readResults(html: string, url: string): { id: string; address: string }[] {
  const only = url.match(/Facility\.aspx\?ID=(\d+)/i)?.[1];
  if (only) return [{ id: only, address: readFacility(html, only).address }];
  const $ = cheerio.load(html);
  if (!/Search Criteria/i.test($("body").text())) throw new Error("State tank search: unreadable results");
  return $("tbody tr").toArray().flatMap((row) => { const id = $(row).find("a[href*='Facility.aspx']").attr("href")?.match(/ID=(\d+)/)?.[1]; return id ? [{ id, address: clean($(row).children().eq(2).text()) }] : []; });
}

export async function fetchStateTanks(addresses: string[], pins: string[]): Promise<StateTankRecord[]> {
  const spots = addresses.map(cityAddress).filter((a): a is Spot => !!a);
  // "56%Western" also finds "5600-16 S. Western", which "5606" would miss.
  const asks = Array.from(new Set(spots.map((at) => `${at.number.length > 2 ? at.number.slice(0, -2) : at.number}%${at.names[0]}`))).slice(0, 4);
  const hits = (await Promise.all(asks.map(search))).flat();
  const near = hits.map((h) => ({ ...h, is: stateAddressIs(h.address, spots) })).filter((h, i, all) => h.is !== "no" && all.findIndex((o) => o.id === h.id) === i).slice(0, 6);
  const sites = await Promise.all(near.map(async (h) => ({ ...h, ...readFacility((await page(`${STATE_TANKS}/Facility.aspx?ID=${h.id}`)).html, h.id) })));
  const mine = sites.filter((s) => s.is === "yes" || pins.some((pin) => s.parcel.length >= 10 && s.parcel.slice(0, 10) === pin.replace(/\D/g, "").slice(0, 10)));
  // The State sometimes files the same tanks under two site numbers.
  const alike = (r: StateTankRecord) => JSON.stringify(r.tanks.map((t) => [t.gallons, t.product, t.status, t.gone]));
  const once = mine.filter((s, i) => !s.record.tanks.length || mine.findIndex((o) => alike(o.record) === alike(s.record)) === i);
  return Promise.all(once.map(async ({ record, pages }) => ({
    ...record,
    tanks: await Promise.all(record.tanks.map(async (tank, i) => tank.status === "removed" || !pages[i] || i >= 12 ? tank
      : { ...tank, ...await page(`${STATE_TANKS}/Tank.aspx?ID=${pages[i]}`).then((p) => readTankPage(p.html), () => ({})) })),
  })));
}
