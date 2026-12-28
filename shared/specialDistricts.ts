import { BUSINESS_USES, checkZoningCompatibility } from "./businessUses";
import { in606, inPilsen, ORDINANCES, type NewHomeRule, type RuleRow } from "./lotRules";
import type { LotRules } from "./officialAreas";

/** Uses a special district prohibits whatever the base district says. Each entry was read in the ordinance itself, at its source. */
const PROHIBITED: { name: RegExp; uses: string[]; listed: string[]; source: string; waiting?: true }[] = [{
  name: /Milwaukee Avenue Special Character Overlay/i,
  uses: ["Gas Station", "Drive-Through Facility", "Car Wash", "Vehicle Sales / Rental (Outdoor)", "Self-Storage Facility"],
  listed: ["Gas stations", "Drive-through facilities", "Car washes", "Vehicle uses with outdoor storage", "Residential storage warehouses", "Strip centers, unless an existing building is reused"],
  source: ORDINANCES.milwaukee.url,
}, ...[false, true].map((waiting) => ({
  // Section 17-3-0604.
  name: waiting ? /^TOD Street, map change pending/ : /^TOD Street:/, waiting: waiting || undefined,
  uses: ["Gas Station", "Drive-Through Facility", "Car Wash", "Vehicle Sales / Rental (Outdoor)", "Self-Storage Facility", "Data Center", "Auto Repair (Minor)", "Auto Repair (Major) / Body Shop"],
  listed: ["Gas stations", "Drive-through facilities", "Car washes", "Vehicle uses with outdoor storage", "Residential storage warehouses", "Data centers", "Vehicle repair shops", "Strip centers"],
  source: ORDINANCES.todStreets.url,
})) as { name: RegExp; uses: string[]; listed: string[]; source: string; waiting?: true }[]];

/**
 * Transit-Oriented Development (TOD) streets, new in October 2026. The City's zoning map does not draw them yet,
 * so they are read from the ordinances by street number. Each needs a text change and a map change; N Ravenswood and
 * N Western have only the first. The rule watch flags any new one.
 */
const TOD_STREETS = [
  { street: /^W(EST)? LAWRENCE\b/, name: "W Lawrence Ave", from: 1500, to: 2400, waiting: false, source: ORDINANCES.todLawrence },
  { street: /^W(EST)? BELMONT\b/, name: "W Belmont Ave", from: 2400, to: 2460, waiting: false, source: ORDINANCES.todLawrence },
  { street: /^N(ORTH)? RAVENSWOOD\b/, name: "N Ravenswood Ave", from: 4001, to: 4799, waiting: true, source: ORDINANCES.todStreets },
  { street: /^N(ORTH)? WESTERN\b/, name: "N Western Ave", from: 3600, to: 4859, waiting: true, source: ORDINANCES.todStreets },
];
export function todStreet(address: string | null | undefined, district: string | null | undefined): { name: string; link: string } | null {
  // The rule sits in the business and commercial chapter of the ordinance.
  if (!/^[BC][123]-/i.test(district ?? "")) return null;
  const [, number, street] = (address ?? "").trim().toUpperCase().match(/^(\d+)(?:-\d+)?\s+(.+)$/) ?? [];
  const hit = TOD_STREETS.find((s) => s.street.test(street ?? "") && Number(number) >= s.from && Number(number) <= s.to);
  return hit ? { name: `TOD Street${hit.waiting ? ", map change pending" : ""}: ${hit.name}`, link: hit.source.url } : null;
}
// These set height, sign or setback rules, not uses.
const NOT_ABOUT_USES = /Height Overlay|Sign District|Setback/i;

export interface ZoningAnswer {
  permission: "permitted" | "special_use" | "not_allowed" | "conditional";
  message: string;
  /** Set when a special district, not the base district, rules the use out. */
  prohibitedBy?: string;
  /** A special district whose use rules have not been read. */
  unchecked?: string;
  /** The City's own page with that district's rules. */
  uncheckedLink?: string;
  /** Whether a new one can be built turns on the homes already on this side of the block. */
  byBlock?: { district: string };
  /** A new home of this kind is stopped near transit. `message` says why for this lot. */
  nearTransit?: boolean;
  /** The home picked is the one already standing here. */
  standing?: boolean;
  /** The use is licensed here today. "grandfathered": the license file shows it may stay. "here": it needs a special use if new. "unsettled": a long gap leaves the question open. */
  existing?: "grandfathered" | "here" | "unsettled";
}
type Lot = Pick<LotRules, "status" | "specialDistricts"> | null | undefined;

export function prohibitedBySpecialDistrict(lot: Lot) {
  return (lot?.specialDistricts ?? []).flatMap((d) => PROHIBITED.filter((p) => p.name.test(d.name)).map((p) => ({ district: d.name, ...p })));
}

export function applySpecialDistricts(use: string, base: ZoningAnswer, lot: Lot): ZoningAnswer {
  const ban = prohibitedBySpecialDistrict(lot).find((p) => p.uses.includes(use));
  if (ban?.waiting) return base.permission === "not_allowed" ? base : { ...base, permission: "conditional",
    message: `City Council named this a Transit-Oriented Development (TOD) street in October 2026, which rules out this use. The matching map change is still in committee, so check with the City before relying on either answer.` };
  if (ban) return { permission: "not_allowed", message: `${use} is prohibited on this lot by the ${ban.district}.`, prohibitedBy: ban.district };
  const blockTest = lot && base.permission === "permitted" && ((in606(lot) && use === "Detached House") || (inPilsen(lot) && ["Detached House", "Two-Flat"].includes(use)));
  const byBlock = lot?.specialDistricts.find((d) => in606({ specialDistricts: [d] }) || inPilsen({ specialDistricts: [d] }));
  if (blockTest && byBlock) return { ...base, byBlock: { district: byBlock.name }, permission: "conditional", message: `A new ${use.toLowerCase()} depends on what already stands on this side of the block. The count is under Special district rules.` };
  const unread = lot?.specialDistricts?.find((d) => !NOT_ABOUT_USES.test(d.name) && !in606({ specialDistricts: [d] }) && !inPilsen({ specialDistricts: [d] }) && !PROHIBITED.some((p) => p.name.test(d.name)));
  return unread ? { ...base, unchecked: unread.name, uncheckedLink: unread.link } : base;
}

/**
 * Finishes an answer that turns on the block, once the page knows what stands on the lot and the block is counted.
 * The rule is about a new house. One that is already there needs no permission to stay, so it is never "check conditions".
 */
export function settleByBlock(use: string, answer: ZoningAnswer, home: { name: string | null; homes: number | null }, rows: RuleRow[], near: NewHomeRule | "unknown" | null = null): ZoningAnswer {
  const a = byBlockCount(use, answer, home, rows);
  // 17-2-0303-B and 17-3-0307: some new homes are stopped near transit.
  if ((use !== "Detached House" && use !== "Two-Flat") || a.permission === "not_allowed" || a.standing || !near) return a;
  const stopped = near !== "unknown" && near.stops.includes(use), what = use === "Detached House" ? "single-family house" : "two-flat";
  if (near === "unknown") return a;
  if (stands(use, home) && (stopped || a.permission === "conditional")) return { ...a, permission: "permitted", standing: true,
    message: `This is already a ${what}, and it can stay one.${stopped ? ` Tearing it down to build a new one is a separate question, and the answer is no. ${near.why}` : ""}` };
  if (stopped) return { ...a, permission: "not_allowed", prohibitedBy: "transit rule for Community Preservation Areas", nearTransit: true, message: near.why };
  return a.permission === "conditional" && !a.byBlock ? { ...a, permission: "permitted", message: `A new ${what} is allowed by right.` } : a;
}
const stands = (use: string, home: { name: string | null; homes: number | null }) =>
  use === "Detached House" ? home.name === "Single-Family Home" && (home.homes ?? 1) === 1 : home.name === "Two-Flat" && (home.homes ?? 2) === 2;
function byBlockCount(use: string, answer: ZoningAnswer, home: { name: string | null; homes: number | null }, rows: RuleRow[]): ZoningAnswer {
  if (!answer.byBlock) return answer;
  const rebuild = rows.find((r) => r.key === "new-house")?.answer ?? null, what = use.toLowerCase();
  if (stands(use, home)) return { ...answer, permission: "permitted", standing: true,
    message: `This is already a ${what}, and it can stay one.${rebuild ? ` Tearing it down to build a new one is a separate question. The block count says: ${lower(rebuild)}.` : ""}` };
  if (rebuild?.startsWith("Allowed")) return { ...answer, permission: "permitted", message: `A new ${what} passes this district's block count.` };
  if (rebuild === "Not allowed") return { ...answer, permission: "not_allowed", prohibitedBy: answer.byBlock.district, message: `A new ${what} does not pass the block count in the ${answer.byBlock.district}. The count is under Special district rules.` };
  return rebuild ? { ...answer, message: `${answer.message} It says: ${lower(rebuild)}.` } : answer;
}
const lower = (words: string) => words[0].toLowerCase() + words.slice(1);

export const zoningAnswer = (use: string, zoning: string, lot?: Lot): ZoningAnswer =>
  applySpecialDistricts(use, checkZoningCompatibility(use, zoning), lot);

export interface UseGroups { byRight: string[]; specialUse: string[]; conditional: string[] }

/** Every use run through the same check the ruling uses. Null when the district sets its own uses. */
export function groupUses(zoning: string | null | undefined, lot?: Lot, settled?: { use: string; answer: ZoningAnswer } | null): UseGroups | null {
  if (!zoning || !/^(RS|RT|RM|B[1-3]|C[1-3]|D[CXRS]|M[1-3])-?\d/i.test(zoning.trim())) return null;
  const groups: UseGroups = { byRight: [], specialUse: [], conditional: [] };
  for (const { name } of BUSINESS_USES) {
    const { permission } = settled?.use === name ? settled.answer : zoningAnswer(name, zoning, lot);
    if (permission === "permitted") groups.byRight.push(name);
    if (permission === "special_use") groups.specialUse.push(name);
    if (permission === "conditional") groups.conditional.push(name);
  }
  return groups;
}

const FAMILIES: [string, string][] = [
  ["RS", "RS-1"], ["RS", "RS-2"], ["RS", "RS-3"], ["RT", "RT-3.5"], ["RT", "RT-4"], ["RM", "RM-5"], ["B1", "B1-2"], ["B2", "B2-2"], ["B3", "B3-2"],
  ["C1", "C1-2"], ["C2", "C2-2"], ["C3", "C3-2"], ["DC", "DC-12"], ["DX", "DX-5"], ["DR", "DR-5"], ["DS", "DS-3"],
  ["M1", "M1-1"], ["M2", "M2-1"], ["M3", "M3-1"],
];

/** District families that list a use, by right if any do, otherwise by special use. */
export function districtsListing(use: string): { families: string[]; by: "By right" | "By special use" } | null {
  const having = (permission: string) => Array.from(new Set(
    FAMILIES.filter(([, code]) => checkZoningCompatibility(use, code).permission === permission).map(([name]) => name)));
  const right = having("permitted");
  if (right.length) return { families: right, by: "By right" };
  const special = having("special_use");
  return special.length ? { families: special, by: "By special use" } : null;
}
