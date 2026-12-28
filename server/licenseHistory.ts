import { titleCaseBusiness } from "@shared/businessLicenses";
import type { LicensedBusiness, LicenseHistory } from "@shared/licenseHistory";
import { mainUse, sameUse, useOfLicense, WHOLE_PROPERTY, type CurrentUse } from "@shared/currentUse";
import { isAtAPlace, LATE_RENEWAL_DAYS, nameKey } from "./newBusinesses";
import { cityAddress } from "./permits";

const LICENSES = "https://data.cityofchicago.org/resource/r5kz-chrr.json";
const PAGE = 5000;
const COLUMNS = "id,address,doing_business_as_name,legal_name,account_number,license_description,business_activity,application_type,license_status,license_status_change_date,license_start_date,date_issued,expiration_date";

export interface LicenseRecord {
  id: string; address: string; doing_business_as_name?: string; legal_name?: string; account_number: string; license_description?: string; business_activity?: string;
  application_type?: string; license_status?: string; license_status_change_date?: string; license_start_date?: string; date_issued?: string; expiration_date?: string;
}
type At = NonNullable<ReturnType<typeof cityAddress>>;

const day = (v?: string) => (v ?? "").slice(0, 10);
const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY;
const STREET_TYPE = /^(ST|AVE|DR|RD|BLVD|CT|PL|LN|TER|CIR|PKWY|HWY|WAY|PATH|TRL|PLZ|SQ)$/;

/** Whether a license was filed for this street number, on its own or inside a range such as "1000-1012 W BELMONT AVE 1ST". */
export function coversAddress(filed: string, at: At): boolean {
  const m = filed.toUpperCase().replace(/[.,]/g, "").replace(/\s+/g, " ").trim().match(/^(\d+)(?: ?- ?(\d+))? (?:([NSEW]) )?(.+)$/);
  if (!m) return false;
  const lo = Number(m[1]);
  // "2934-36" is short for 2934-2936.
  const hi = m[2] ? Number(m[2].length < m[1].length ? m[1].slice(0, m[1].length - m[2].length) + m[2] : m[2]) : lo;
  const number = Number(at.number);
  // One side of a street has odd numbers and the other even, so a range covers one side only.
  if (number < lo || number > hi || (number - lo) % 2) return false;
  if (at.direction && m[3] !== at.direction) return false;
  const street = at.names.map(n => n.replace(/\./g, "")).filter(n => m[4] === n || m[4].startsWith(`${n} `)).sort((a, b) => b.length - a.length)[0];
  if (!street) return false;
  const next = m[4].slice(street.length).trim().split(" ")[0];
  return !at.type || !STREET_TYPE.test(next) || next === at.type;
}

function search(at: At): string {
  const block = at.number.length > 2 ? at.number.slice(0, -2) : "";
  const starts = [`${at.number} `, `${block}__-%`, `${block}__ -%`, ...(block ? [] : ["_-%", "_ -%"])];
  const text = (v: string) => v.replace(/'/g, "''");
  return at.names.flatMap(name => starts.map(start =>
    `address like '${start}${start.endsWith("%") && at.direction ? " " : ""}${at.direction ? `${at.direction} ` : start.endsWith("%") ? "" : "%"}${text(name)}%'`)).join(" OR ");
}

async function recordsAt(at: At): Promise<LicenseRecord[]> {
  const found: LicenseRecord[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const query = new URLSearchParams({ $select: COLUMNS, $where: search(at), $order: "id", $limit: String(PAGE), $offset: String(offset) });
    const response = await fetch(`${LICENSES}?${query}`, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`City license file answered ${response.status}`);
    const page = await response.json() as LicenseRecord[];
    if (!Array.isArray(page)) throw new Error("City license file sent something unreadable");
    found.push(...page);
    if (page.length < PAGE) return found.filter(row => coversAddress(row.address ?? "", at));
  }
}

const COMPANY = /\b(INC|INCORPORATED|LLC|L L C|LLP|LP|LTD|LIMITED|CORP|CORPORATION|COMPANY|CO|PC|P C|PARTNERSHIP|ASSOCIATION|FOUNDATION|CHURCH)\b/;

/** A license runs to its expiration date unless the City cancelled or revoked it first. An appealed revocation is still open. */
function term(row: LicenseRecord): { from: string; to: string } | null {
  const from = day(row.license_start_date) || day(row.date_issued);
  if (!from) return null;
  let to = day(row.expiration_date) || from;
  const changed = day(row.license_status_change_date);
  if (/^(AAC|REV)$/.test(row.license_status ?? "") && changed && changed < to) to = changed;
  return to < from ? null : { from, to };
}

export function licensedBusinesses(rows: LicenseRecord[], today: string): Pick<LicenseHistory, "businesses" | "other"> {
  // The same account or the same name at one property is one business, however many licenses or companies it has had.
  const groups: { accounts: Set<string>; names: Set<string>; rows: LicenseRecord[] }[] = [];
  for (const row of rows) {
    const name = nameKey(row.doing_business_as_name || row.legal_name);
    const mine = groups.filter(g => g.accounts.has(row.account_number) || (!!name && g.names.has(name)));
    const group = mine[0] ?? { accounts: new Set<string>(), names: new Set<string>(), rows: [] };
    if (!mine.length) groups.push(group);
    for (const extra of mine.slice(1)) {
      extra.accounts.forEach(a => group.accounts.add(a)); extra.names.forEach(n => group.names.add(n)); group.rows.push(...extra.rows);
      groups.splice(groups.indexOf(extra), 1);
    }
    group.accounts.add(row.account_number); if (name) group.names.add(name); group.rows.push(row);
  }

  const businesses: LicensedBusiness[] = [], other: LicensedBusiness[] = [];
  for (const { rows: all } of groups) {
    const place = all.filter(r => isAtAPlace(r.license_description ?? "", r.business_activity) && term(r));
    const used = (place.length ? place : all).flatMap(row => { const t = term(row); return t ? [{ row, ...t }] : []; })
      .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
    if (!used.length) continue;
    const spans: { from: string; to: string }[] = [];
    for (const { from, to } of used) {
      const last = spans[spans.length - 1];
      // Renewals are often issued months late, so a short gap is one unbroken stretch.
      if (last && daysBetween(last.to, from) <= LATE_RENEWAL_DAYS) { if (to > last.to) last.to = to; }
      else spans.push({ from, to });
    }
    const final = used.reduce((a, b) => b.to > a.to || (b.to === a.to && b.row.license_status === "AAI") ? b : a);
    const inForce = used.some(u => u.from <= today && u.to >= today);
    const status = final.row.license_status;
    const newest = [...used].reverse();
    const unique = (list: (string | undefined)[]) => Array.from(new Set(list.map(v => (v ?? "").trim()).filter(Boolean)));
    const names = new Map<string, string>();
    for (const { row } of newest) { const n = (row.doing_business_as_name || row.legal_name || "").trim(); if (n && !names.has(nameKey(n))) names.set(nameKey(n), titleCaseBusiness(n)); }
    const [name = "Name not on file", ...otherNames] = Array.from(names.values());
    const companies = new Map<string, string>();
    for (const { row } of newest) { const n = (row.legal_name ?? "").trim(); if (COMPANY.test(n.toUpperCase().replace(/\./g, "")) && !companies.has(nameKey(n))) companies.set(nameKey(n), titleCaseBusiness(n)); }
    const through = (span: { from: string; to: string }) => Math.max(0, daysBetween(span.from, span.to < today ? span.to : today));
    (place.length ? businesses : other).push({
      name, otherNames, companies: Array.from(companies.values()), spans, inForce,
      sinceBeforeRecords: used[0].row.application_type === "RENEW",
      ending: status === "REV" ? "revoked" : status === "AAC" ? "cancelled" : status === "REA" ? "appealed" : inForce ? "expires" : "expired",
      years: Math.round(spans.reduce((sum, s) => sum + through(s), 0) / 365.25 * 10) / 10,
      licenses: unique(newest.map(u => u.row.license_description)),
      activities: unique(newest.flatMap(u => (u.row.business_activity ?? "").split(" | "))),
      addresses: unique(newest.map(u => u.row.address.replace(/\s+/g, " "))),
      movedHere: used[0].row.application_type === "C_LOC",
    });
  }
  const newestFirst = (a: LicensedBusiness, b: LicensedBusiness) => Number(b.inForce) - Number(a.inForce)
    || b.spans[b.spans.length - 1].to.localeCompare(a.spans[a.spans.length - 1].to) || a.name.localeCompare(b.name);
  return { businesses: businesses.sort(newestFirst), other: other.sort(newestFirst) };
}

/** One use, only when every licensed business here points to it, or one of them is the whole property. Several different tenants are never guessed between. */
export function currentUse(rows: LicenseRecord[], today: string): CurrentUse | null {
  const place = rows.flatMap(row => { const t = term(row); return t && isAtAPlace(row.license_description ?? "", row.business_activity) ? [{ row, ...t, use: useOfLicense(row.license_description, row.business_activity) }] : []; });
  const now = place.filter(p => p.from <= today && p.to >= today);
  const tenants = new Map<string, typeof now>();
  for (const p of now) tenants.set(p.row.account_number, [...(tenants.get(p.row.account_number) ?? []), p]);
  const found = Array.from(tenants.values()).map(all => {
    const use = mainUse(Array.from(new Set(all.flatMap(p => p.use ? [p.use] : []))));
    const liquor = all.some(p => /^Consumption on Premises/i.test(p.row.license_description ?? ""));
    // A grocery store with a liquor license holds a package goods license too, so the two together do not say which it is.
    if (use === "Liquor Store (Package Goods)" && all.some(p => /^Retail Food/i.test(p.row.license_description ?? ""))) return { use: null, all };
    return { use: use === "Restaurant (No Liquor)" && liquor ? "Restaurant (With Liquor)" : use, all };
  });
  const pick = found.find(f => WHOLE_PROPERTY.includes(f.use ?? "")) ?? (found.every(f => f.use && f.use === found[0].use) ? found[0] : undefined);
  if (!pick?.use) return null;
  const same = place.filter(p => p.use && sameUse(p.use, pick.use!) && p.from <= today).sort((a, b) => a.from.localeCompare(b.from));
  let end = same[0].to, gap: CurrentUse["gap"] = null;
  for (const p of same.slice(1)) {
    const days = daysBetween(end, p.from);
    if (days > LATE_RENEWAL_DAYS && days / 30.44 > (gap?.months ?? 0)) gap = { from: end, to: p.from, months: Math.floor(days / 30.44) };
    if (p.to > end) end = p.to;
  }
  const mine = pick.all.find(p => p.use) ?? pick.all[0];
  return { use: pick.use, name: titleCaseBusiness((mine.row.doing_business_as_name || "The business").trim()), since: same[0].from, sinceBeforeRecords: same[0].row.application_type === "RENEW",
    through: same.filter(p => p.to >= today).map(p => p.to).sort().pop()!, gap };
}

/** Every address of the property is asked for at once. An address that could not be searched is named, never read as "none". */
export async function getLicenseHistory(address: string, otherAddresses: Promise<string[]> = Promise.resolve([]), now = new Date()): Promise<LicenseHistory> {
  const searched: string[] = [], missedAddresses: string[] = [];
  const records = new Map<string, LicenseRecord>();
  const look = async (where: string) => {
    const at = cityAddress(where);
    searched.push(where);
    try {
      if (!at) throw new Error("address could not be read");
      for (const row of await recordsAt(at)) records.set(row.id, row);
    } catch (error) { console.error("[license history]", (error as Error).message); missedAddresses.push(where); }
  };
  const own = look(address);
  const others = otherAddresses.then(list => Promise.all(Array.from(new Set(list)).filter(a => a !== address).map(look)));
  await Promise.all([own, others]);
  const today = now.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  return { ...licensedBusinesses(Array.from(records.values()), today), currentUse: missedAddresses.length ? null : currentUse(Array.from(records.values()), today), searched, missedAddresses };
}
