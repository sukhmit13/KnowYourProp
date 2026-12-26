import fs from "fs";
import path from "path";
import { DATA_DIR, onListChange } from "../keptLists";
import { findCityAddress } from "../cityAddress";
import { parseAddresses, pointInRings } from "./address";
import type { ApplicantStatement, ApplicationFacts } from "./application";

const MAP = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/Zoning/MapServer";
const CLERK = "https://api.chicityclerkelms.chicago.gov";

export type Outcome = "granted" | "denied" | "withdrawn" | "continued" | "dismissed" | "passed" | "failed" | "repealed" | "pending" | "not recorded";
/** One rezoning or Zoning Board case. The attorney fields say plainly when no name is known. */
export interface ZoningCase {
  record: string;
  kind: "rezoning" | "zba";
  outcome: Outcome;
  address: string | null;
  description: string | null;
  year: number;
  filed: string | null;
  decided: string | null;
  ward: number | null;
  wardFiled: number | null;
  lat: number | null;
  lon: number | null;
  shape: number[][][] | null;
  fromZone: string | null;
  toZone: string | null;
  applicant: string | null;
  attorney: string | null;
  firm: string | null;
  /** The applicant's own words on why and what they plan, from the form. */
  statement?: ApplicantStatement | null;
  /** named · self · alderman · unreadable · none (the source has no document) · null (not read yet) */
  nameStatus: string | null;
  url: string | null;
  docUrl: string | null;
}

async function json(url: string): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      if (body?.error) throw new Error(body.error.message ?? "source error");
      return body;
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
}

let wards: { ward: number; rings: number[][][] }[] | null = null;
onListChange("chicago_wards.geojson", () => { wards = null; });
export function wardAt(lon: number, lat: number): number | null {
  wards ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, "chicago_wards.geojson"), "utf8")).features.flatMap((f: any) =>
    (f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates]).map((rings: number[][][]) => ({ ward: Number(f.properties.ward), rings })));
  return wards!.find((w) => pointInRings([lon, lat], w.rings))?.ward ?? null;
}
export const middle = (rings?: number[][][] | null): [number, number] | null => rings?.[0]?.length
  ? [0, 1].map((i) => rings[0].reduce((sum, p) => sum + p[i], 0) / rings[0].length) as [number, number] : null;

/** The docket's result column is typed by hand: "GRANTD", "DWOP", "CONT TO JAN", "Granted 11/18/16". */
export function boardOutcome(text: string | null | undefined): Outcome {
  const s = String(text ?? "").toUpperCase();
  if (/WITHD|WIHD/.test(s)) return "withdrawn";
  if (/DWOP|DISMISS/.test(s)) return "dismissed";
  if (/\bDEN/.test(s) && !/GRANT/.test(s)) return "denied";
  if (/GRANT|APPROV/.test(s)) return "granted";
  if (/\bCONT\b|CONTINU/.test(s)) return "continued";
  return "not recorded";
}

export async function fetchLayer(layer: number, where: string, fields: string, onPage?: (n: number) => void): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    const page = (await json(`${MAP}/${layer}/query?${new URLSearchParams({
      where, outFields: fields, returnGeometry: "true", outSR: "4326", maxAllowableOffset: "0.00001", geometryPrecision: "6",
      orderByFields: "OBJECTID", resultOffset: String(rows.length), resultRecordCount: "1000", f: "json",
    })}`)).features as any[];
    rows.push(...page);
    onPage?.(rows.length);
    if (page.length < 1000) return rows;
  }
}

export function docketCases(rows: any[]): ZoningCase[] {
  const cases = new Map<string, ZoningCase>();
  for (const row of rows) {
    const a = row.attributes;
    const record = String(a.ORDINANCE ?? "").replace(/\s/g, "").toUpperCase();
    // Z variations, S special uses, A appeals of a staff decision. Anything else is a typing error.
    const parts = record.match(/^(\d+)-(\d\d)-([SZA])$/);
    if (!parts) continue;
    const short = Number(parts[2]);
    const year = short > 60 ? 1900 + short : 2000 + short;
    if (year > new Date().getFullYear()) continue;
    let judgment = String(a.JUDGMENT ?? "").trim();
    let description = String(a.DESC_ ?? "").replace(/\s+/g, " ").trim();
    let outcome = boardOutcome(judgment);
    // A few rows have the result and the description in each other's column.
    if (outcome === "not recorded" && description.length < 25 && boardOutcome(description) !== "not recorded") {
      outcome = boardOutcome(description);
      description = judgment;
    }
    const shape = row.geometry?.rings ?? null;
    const at = middle(shape);
    const known = cases.get(record);
    if (known) {
      if (known.outcome === "not recorded" || known.outcome === "continued") known.outcome = outcome;
      if (shape && known.shape) known.shape = [...known.shape, ...shape];
      continue;
    }
    cases.set(record, {
      record, kind: "zba", outcome, year, address: String(a.ADDRESS ?? "").replace(/\s+/g, " ").trim() || null,
      description: description && !/^(x+|0)$/i.test(description) ? description : null,
      filed: null, decided: null, ward: at ? wardAt(at[0], at[1]) : null, wardFiled: null,
      lon: at?.[0] ?? null, lat: at?.[1] ?? null, shape, fromZone: null, toZone: null,
      applicant: null, attorney: null, firm: null, nameStatus: null, url: null, docUrl: null,
    });
  }
  return Array.from(cases.values());
}

const date = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 10) : null);
export function clerkOutcome(status: string): Outcome {
  if (/^(passed|adopted|approved)/i.test(status)) return "passed";
  if (/withdr/i.test(status)) return "withdrawn";
  if (/repeal/i.test(status)) return "repealed";
  if (/fail|placed on file|not passed|dismiss|reject/i.test(status)) return "failed";
  return "pending";
}
/** O2024-0008452 and SO2024-0008452 are one filing before and after it was amended. */
export const recordKey = (record: string) => record.replace(/\s/g, "").toUpperCase().replace(/^S?[O0](?=\d{4}-)/, "O");
/** Application number, e.g. 22389 from "App No. 22389T1". */
const applicationNumber = (text: string | null | undefined) => String(text ?? "").match(/(?:App(?:lication)?\.?\s*(?:No|#)?\.?\s*|^)(A-?\d{3,5}|\d{5})(?:T1)?\s*$/i)?.[1].replace("-", "").toUpperCase() ?? null;

export function clerkCase(m: any): ZoningCase | null {
  const title = String(m.title ?? "").replace(/\s+/g, " ").trim();
  if (!/zonn?ing reclassif|^amendment of (?!municipal code).*planned development/i.test(title) || !m.recordNumber) return null;
  const outcome = clerkOutcome(String(m.subStatus ?? m.status ?? ""));
  return {
    record: m.recordNumber, kind: "rezoning", outcome, year: Number(m.fileYear),
    address: title.match(/\bat\s+(\d.*?)(?:\s*-?\s*App(?:lication)?\.?\s*(?:No|#).*)?$/i)?.[1].replace(/[\s-]+$/, "") ?? null,
    description: title, filed: date(m.introductionDate), decided: outcome === "pending" ? null : date(m.finalActionDate),
    ward: null, wardFiled: null, lat: null, lon: null, shape: null, fromZone: null, toZone: null,
    applicant: null, attorney: null, firm: null, nameStatus: null,
    url: `https://chicityclerkelms.chicago.gov/Matter/?matterId=${m.matterId}`, docUrl: null,
  };
}

/** A fixed order, because the default one shifts between pages and drops records. */
export async function fetchClerkYear(year: number): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    const page = await json(`${CLERK}/matter?${new URLSearchParams({
      search: '"Zoning Reclassification"', filter: `fileYear eq ${year}`, sort: "recordNumber asc", top: "100", skip: String(rows.length),
    })}`);
    if (!Array.isArray(page.data)) throw new Error("Unexpected Clerk reply");
    rows.push(...page.data);
    if (page.data.length < 100) {
      const got = new Set(rows.map((m) => m.matterId)).size;
      if (typeof page.meta?.count === "number" && got < page.meta.count) throw new Error(`Clerk list for ${year} is short: ${got} of ${page.meta.count}`);
      break;
    }
    if (rows.length > 3000) throw new Error("Clerk paging did not end");
  }
  return rows;
}
export const fetchMatter = (id: string) => json(`${CLERK}/matter/${id}`);

/** The file that holds the application: its own PDF on newer records, inside the filing on older ones. */
export function applicationFile(attachments: any[] | null | undefined): { path: string; own: boolean } | null {
  const pdfs = (attachments ?? []).filter((a) => /\.pdf$/i.test(a?.path ?? ""));
  const name = (a: any) => String(a.fileName ?? "").toUpperCase();
  const byOriginal = (a: any, b: any) => Number(/^S/.test(name(a))) - Number(/^S/.test(name(b))) || name(a).localeCompare(name(b));
  const own = pdfs.filter((a) => /APPLI?CATION|\bAPP\b/.test(name(a))).sort(byOriginal)[0];
  if (own) return { path: own.path, own: true };
  const whole = pdfs.filter((a) => !/LETTER|EDS|NARRATIVE|PLANS|NOTICE|EXHIBIT|ORDINANCE\.PDF/.test(name(a))).sort(byOriginal)[0];
  return whole ? { path: whole.path, own: false } : null;
}

/**
 * Adds what the zoning map knows (area, resulting district) to each Council record. A dated change with
 * no Council record online, mostly before 2010, becomes its own row.
 */
export function addMapChanges(cases: ZoningCase[], polygons: any[]): ZoningCase[] {
  const byKey = new Map<string, ZoningCase>();
  for (const c of cases) {
    byKey.set(recordKey(c.record), c);
    const app = applicationNumber(c.description);
    if (app && !byKey.has(app)) byKey.set(app, c);
  }
  const added = new Map<string, ZoningCase>();
  const zonesOf = new Map<ZoningCase, Set<string>>();
  for (const { attributes: a, geometry } of polygons) {
    const shape = geometry?.rings as number[][][] | undefined;
    // Two entries carry impossible years (0219). A change without a date cannot be placed in a history.
    const day = a.ORDINANCE_DATE ? new Date(a.ORDINANCE_DATE).toISOString().slice(0, 10) : "";
    if (!shape || !middle(shape) || !/^(19|20)\d\d-/.test(day)) continue;
    const number = applicationNumber(a.ORDINANCE_NUM);
    let c = (a.CLERK_DOCNO && byKey.get(recordKey(a.CLERK_DOCNO))) || (number && byKey.get(number)) || null;
    // Five-digit application numbers are never reused. For the rest, dates far apart mean another case.
    if (c && c.decided && !/^\d{5}$/.test(number ?? "") && Math.abs(Date.parse(c.decided) - Date.parse(day)) > 200 * 86_400_000) c = null;
    const id = `Map change ${a.ORDINANCE_NUM ?? a.CLERK_DOCNO ?? "unnumbered"}, ${a.ZONE_CLASS} (${day})`;
    c ??= added.get(id) ?? null;
    if (!c) {
      const at = middle(shape)!;
      c = {
        record: id, kind: "rezoning", outcome: "passed", year: Number(day.slice(0, 4)), address: null, description: null, filed: null, decided: day,
        ward: wardAt(at[0], at[1]), wardFiled: null, lon: at[0], lat: at[1], shape: null, fromZone: null, toZone: null,
        applicant: null, attorney: null, firm: null, nameStatus: "none", url: a.CLERK_URL ?? null, docUrl: null,
      };
      added.set(id, c);
    }
    const first = !zonesOf.has(c);
    if (first) zonesOf.set(c, new Set());
    zonesOf.get(c)!.add(String(a.ZONE_CLASS).replace(/^PD\s+/, "PD ").trim());
    c.shape = first ? shape : [...c.shape!, ...shape];
    c.toZone = Array.from(zonesOf.get(c)!).sort().join(" + ");
    const at = middle(c.shape)!;
    [c.lon, c.lat, c.ward] = [at[0], at[1], wardAt(at[0], at[1])];
  }
  return [...cases, ...Array.from(added.values())];
}

export interface BoardResolution { caseId: string | null; propertyAddress: string | null; representativeRaw: string | null; applicantName: string | null; decisionDate: string | Date | null; pdfUrl: string; rawCaseText?: string | null }
const SIGNED: Record<string, Outcome> = { GRANTED: "granted", APPROVED: "granted", DENIED: "denied", WITHDRAWN: "withdrawn", DISMISSED: "dismissed" };
/** The result as the Board signed it, "ACTION OF BOARD- VARIATION GRANTED". Null for a continuance or unreadable text. */
export function signedOutcome(text: string | null | undefined): Outcome | null {
  const action = String(text ?? "").toUpperCase().replace(/\s+/g, " ")
    .match(/ACTION OF BOARD[-–— ]*(?:APPLICATION |VARIATION |SPECIAL USE )?(GRANTED|APPROVED|DENIED|WITHDRAWN|DISMISSED|CONTINUED)\b/)?.[1];
  return SIGNED[action ?? ""] ?? null;
}
/**
 * The docket has no names. Signed resolutions do, and their result replaces the docket's, which can be left at "continued". A resolution's case number can lose its first digits,
 * so the house number has to agree too.
 */
export function addBoardNames(cases: ZoningCase[], resolutions: BoardResolution[], nameFor: (raw: string) => string): void {
  const house = (s: string | null) => String(s ?? "").match(/\d+/)?.[0] ?? "";
  const index = new Map<string, ZoningCase[]>();
  for (const c of cases) if (c.kind === "zba") {
    const key = `${c.record.replace(/^\d+-/, "")}|${house(c.address)}`;
    index.set(key, [...(index.get(key) ?? []), c]);
  }
  const signedOn = new Map<ZoningCase, string>();
  for (const r of resolutions) {
    const id = String(r.caseId ?? "").toUpperCase();
    const c = (index.get(`${id.replace(/^\d+-/, "")}|${house(r.propertyAddress)}`) ?? []).find((x) => x.record.split("-")[0].endsWith(id.split("-")[0]));
    if (!c) continue;
    const day = r.decisionDate ? new Date(r.decisionDate).toISOString().slice(0, 10) : null;
    if (!c.decided || (day && day > c.decided)) { c.decided = day; c.docUrl = r.pdfUrl; }
    const signed = signedOutcome(r.rawCaseText);
    if (signed && (day ?? "") >= (signedOn.get(c) ?? "")) { c.outcome = signed; signedOn.set(c, day ?? ""); }
    const raw = String(r.representativeRaw ?? "").trim();
    if (r.applicantName && r.applicantName !== "None") c.applicant ??= r.applicantName;
    if (!raw || c.nameStatus === "named") continue;
    if (/^(SELF|SAME AS|NONE|N\/A)/i.test(raw) || raw.toUpperCase() === c.applicant?.toUpperCase()) c.nameStatus = "self";
    else { c.nameStatus = "named"; c.attorney = nameFor(raw); }
  }
}

/** Records who filed. An alderperson can file a rezoning without an application or an attorney. */
export function applyApplication(c: ZoningCase, sponsor: string | null, facts: ApplicationFacts | null, docUrl: string | null, noDocument = false): void {
  c.docUrl = docUrl;
  c.wardFiled = facts?.wardFiled ?? null;
  c.fromZone = facts?.fromZone ?? null;
  c.statement = facts?.statement ?? null;
  c.toZone ??= facts?.toZone ?? null;
  const filedByCouncil = !!sponsor && !/Transmittal|Mayor|Dept|Department|Clerk/i.test(sponsor);
  if (filedByCouncil && facts?.nameStatus !== "named") {
    c.nameStatus = "alderman";
    c.applicant = sponsor;
  } else if (facts) {
    c.nameStatus = facts.nameStatus;
    [c.attorney, c.firm, c.applicant] = [facts.attorney, facts.firm, facts.applicant];
  } else if (noDocument) c.nameStatus = "none";
}

/** Rezonings the city has not drawn on its map yet are placed by its address finder. No sure match leaves the case without a ward. */
export async function placeByAddress(cases: ZoningCase[], find: typeof findCityAddress = findCityAddress): Promise<number> {
  const waiting = cases.filter((c) => c.lat == null && c.address);
  let placed = 0;
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (let c = waiting.pop(); c; c = waiting.pop()) {
      const [a] = parseAddresses(c.address);
      if (!a?.dir) continue;
      const answer = await find([a.lo, a.dir, a.name, a.suffix].filter(Boolean).join(" ")).catch(() => null);
      if (answer?.kind !== "one") continue;
      c.lat = answer.match.lat;
      c.lon = answer.match.lon;
      c.ward ??= wardAt(c.lon, c.lat);
      placed++;
    }
  }));
  return placed;
}

/**
 * The Clerk gave many filings a second number, mostly in 2023, and left the first at "introduced".
 * The unresolved copy is dropped, so one rezoning is shown and counted once.
 */
export function mergeRefiled(cases: ZoningCase[]): { kept: ZoningCase[]; dropped: string[] } {
  const title = (c: ZoningCase) => (c.description ?? "").replace(/\s*-\s*App\b.*$|\([^)]*\)/gi, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const application = (c: ZoningCase) => c.description?.match(/App(?:lication)?\.?\s*(?:No|#)\.?\s*(\d{5})/i)?.[1] ?? null;
  const place = (c: ZoningCase) => c.address?.match(/\d+/)?.[0] ?? "";
  const groups = new Map<string, ZoningCase[]>();
  const council = cases.filter((c) => c.kind === "rezoning" && !c.record.startsWith("Map change"));
  for (const c of council) for (const key of [`title ${title(c)}`, application(c) && `app ${application(c)} ${place(c)}`]) {
    if (key) groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const dropped = new Set<ZoningCase>();
  const newestFirst = [...council].sort((a, b) => (b.filed ?? "").localeCompare(a.filed ?? "") || b.record.localeCompare(a.record));
  for (const c of newestFirst.reverse()) {
    if (c.outcome !== "pending") continue;
    const [no, year] = [application(c), Number(c.filed?.slice(0, 4))];
    const copies = [...(groups.get(`title ${title(c)}`) ?? []).filter((o) => Math.abs(Number(o.filed?.slice(0, 4)) - year) <= 1 && (!no || !application(o) || no === application(o))),
      ...(no ? groups.get(`app ${no} ${place(c)}`) ?? [] : [])].filter((o) => o !== c && !dropped.has(o));
    const same = copies.find((o) => o.outcome !== "pending") ?? copies[0];
    if (!same) continue;
    // The copy can hold the only readable application.
    if (same.nameStatus !== "named" && c.nameStatus === "named") Object.assign(same, { nameStatus: c.nameStatus, attorney: c.attorney, firm: c.firm, applicant: c.applicant });
    same.statement ??= c.statement;
    same.fromZone ??= c.fromZone;
    same.toZone ??= c.toZone;
    dropped.add(c);
  }
  return { kept: cases.filter((c) => !dropped.has(c)), dropped: Array.from(dropped, (c) => c.record) };
}
