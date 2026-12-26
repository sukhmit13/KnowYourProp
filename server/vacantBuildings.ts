import { feetTo } from "./placesNearby";
import { getShared, putShared } from "./sharedCache";
import type { VacantAddress, VacantBuildings } from "../shared/whatsNearby";

/**
 * Vacant buildings within ½ mile. The section used to read only the City's list of fines on buildings owned by
 * lenders, which gained 8 records in all of 2025. Residents' 311 reports and building inspectors' notices cover any owner.
 */
const CITY = "https://data.cityofchicago.org/resource";
const HALF_MILE = 805;
const NOTICES = "('CN193100','CN193105','CN193110')";
const PAGE = 5000;

async function rows(set: string, where: string, select: string): Promise<any[]> {
  const res = await fetch(`${CITY}/${set}.json?${new URLSearchParams({ $select: select, $where: where, $limit: String(PAGE) })}`, { signal: AbortSignal.timeout(20_000) });
  const body = await res.json();
  if (!res.ok || !Array.isArray(body)) throw new Error(`City data ${set}: HTTP ${res.status}`);
  if (body.length >= PAGE) throw new Error(`City data ${set}: more than ${PAGE} rows`);
  return body;
}
const tidy = (address: unknown) => String(address ?? "").toUpperCase().replace(/\s+/g, " ").trim();
/** Callers often leave off "St" or "Ave". Such an address joins the full one, but only when there is a single match. */
export function sameAddresses(addresses: string[]): (address: unknown) => string {
  const all = Array.from(new Set(addresses.map(tidy).filter(Boolean))), full = new Map<string, string>();
  for (const a of all) {
    const longer = all.filter((b) => b.startsWith(`${a} `) && /^ [A-Z]+$/.test(b.slice(a.length)));
    if (longer.length === 1) full.set(a, longer[0]);
  }
  return (address) => { const a = tidy(address); return full.get(a) ?? a; };
}
const yearsBefore = (day: string, years: number) => `${Number(day.slice(0, 4)) - years}${day.slice(4)}`;

export function buildVacantBuildings(lat: number, lon: number, reports: any[], notices: any[], fines: any[], now: string): VacantBuildings {
  const to = now.slice(0, 10), from = yearsBefore(to, 1), twoYears = yearsBefore(to, 2);
  const miles = (r: any) => feetTo(lat, lon, { at: [[[Number(r.longitude), Number(r.latitude)]]] }) / 5280;
  const same = sameAddresses([...reports.map((r) => r.street_address), ...notices.map((r) => r.address), ...fines.map((r) => r.property_address)]);
  const found = new Map<string, VacantAddress>(), byYear = new Map<number, Set<string>>();
  const entry = (address: string, r: any) => {
    const known = found.get(address) ?? { address, miles: miles(r), reports: 0, lastReported: null, open: false, cited: null };
    found.set(address, known);
    return known;
  };
  for (const r of reports) {
    const address = same(r.street_address), date = String(r.created_date ?? "").slice(0, 10);
    if (!address || !date) continue;
    const year = Number(date.slice(0, 4));
    byYear.set(year, (byYear.get(year) ?? new Set()).add(address));
    if (date <= from) continue;
    const e = entry(address, r);
    e.reports++;
    if (!e.lastReported || date > e.lastReported) e.lastReported = date;
    if (/^open$/i.test(r.status ?? "")) e.open = true;
  }
  for (const n of notices) {
    const address = same(n.address), date = String(n.violation_date ?? "").slice(0, 10);
    if (!address || !date) continue;
    const e = entry(address, n);
    if (!e.cited || date > e.cited.date) e.cited = { date, status: String(n.violation_status ?? "") };
  }
  const all = Array.from(found.values()), near = (a: { miles: number }, b: { miles: number }) => a.miles - b.miles;
  const isCurrent = (a: VacantAddress) => a.reports > 0 || (a.cited?.date ?? "") > twoYears;
  const lenders = new Map<string, VacantBuildings["lenderFines"][number]>();
  for (const f of fines) {
    const address = same(f.property_address), date = f.issued_date ? String(f.issued_date).slice(0, 10) : null;
    if (!address) continue;
    const e = lenders.get(address) ?? { address, miles: miles(f), owner: "", violations: 0, last: null, due: 0 };
    lenders.set(address, e);
    e.violations++;
    e.due += Math.max(0, Number(f.current_amount_due) || 0);
    if (!e.owner || (date && (!e.last || date > e.last))) e.owner = String(f.entity_or_person_s_ ?? "").replace(/,\s*$/, "").trim();
    if (date && (!e.last || date > e.last)) e.last = date;
  }
  const thisYear = Number(to.slice(0, 4));
  return {
    checkedAt: now, from, to, current: all.filter(isCurrent).sort(near), earlier: all.filter((a) => !isCurrent(a)).sort(near),
    years: Array.from({ length: thisYear - 2018 }, (_, i) => ({ year: 2019 + i, addresses: byYear.get(2019 + i)?.size ?? 0 })),
    lenderFines: Array.from(lenders.values()).sort(near),
  };
}

const running = new Map<string, Promise<VacantBuildings>>();
/** One lookup a day per spot, shared by everyone. */
export async function getVacantBuildings(lat: number, lon: number): Promise<VacantBuildings> {
  const key = `v2:${lat.toFixed(4)},${lon.toFixed(4)}`;
  const kept = await getShared("vacant-buildings", key, 1).catch(() => null);
  if (kept) return kept.body as VacantBuildings;
  const active = running.get(key);
  if (active) return active;
  const near = `within_circle(location,${lat},${lon},${HALF_MILE})`;
  const work = (async () => {
    const [reports, notices, fines] = await Promise.all([
      rows("v6vf-nfxy", `sr_type='Vacant/Abandoned Building Complaint' AND duplicate=false AND created_date>='2019-01-01' AND ${near}`, "street_address,created_date,status,latitude,longitude"),
      rows("22u3-xenr", `violation_code in ${NOTICES} AND violation_date>='2019-01-01' AND ${near}`, "address,violation_date,violation_status,latitude,longitude"),
      rows("kc9i-wq85", near, "property_address,issued_date,entity_or_person_s_,current_amount_due,latitude,longitude"),
    ]);
    const body = buildVacantBuildings(lat, lon, reports, notices, fines, new Date().toISOString());
    await putShared("vacant-buildings", key, body).catch(() => undefined);
    return body;
  })().finally(() => running.delete(key));
  running.set(key, work);
  return work;
}
