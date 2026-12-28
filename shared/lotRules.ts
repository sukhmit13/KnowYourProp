import type { LotRules } from "./officialAreas";
import { ZONING_LIMITS } from "./zoningLimits";
import { spaceBehind, type LotLayout } from "./lotLayout";

/** One side of the street between the two nearest cross streets, counted from county records. */
export interface BlockLots {
  lots: number;
  oneHome: number;
  twoHomes: number;
  threePlus: number;
  /** More than one home, but the county does not say how many. */
  severalHomes: number;
  /** Vacant land and garages. */
  vacant: number;
  /** No homes, such as a store. */
  noHomes: number;
  /** The county record does not say whether the building holds homes. */
  unclear: number;
  year: string;
}
export interface BlockFacts {
  street: string;
  from: number; to: number;
  crossStreets: [string, string];
  /** null when it was not needed or could not be counted. */
  side: BlockLots | null;
  /** Extra homes the City has pre-approved on both sides of this block in the calendar year. */
  adu: { year: number; approved: number; waiting: number } | null;
}
export interface RuleSource { label: string; url: string }
export interface RuleRow { key: string; rule: string; answer: string; why: string; source: RuleSource; also?: RuleSource }

type Lot = (Pick<LotRules, "specialDistricts"> & Partial<Pick<LotRules, "aro">>) | null | undefined;
const clerk = (label: string, id: string): RuleSource => ({ label, url: `https://chicityclerkelms.chicago.gov/Matter/?matterId=${id}` });
/** Every rule below was read in the ordinance the City Clerk publishes at these links. */
export const ORDINANCES = {
  block606: clerk("SO2020-6206", "63478CF8-E10D-ED11-82E3-001DD80693B4"),
  changes2024: clerk("SO2024-0011001", "C3F5E354-5F44-EF11-8409-001DD8306DF0"),
  /** Set up the demolition fee and its two exceptions. SO2024-0011001 raised the amounts and left the exceptions alone. */
  demolition2021: clerk("O2021-746", "643BE2FC-E10D-ED11-82E3-001DD80698CB"),
  twoFlat: clerk("O2024-0014256", "0DD5E942-F3B0-EF11-B8E9-001DD809D24B"),
  pilsen: clerk("O2021-1650", "FADA7C04-E20D-ED11-82E3-001DD80693B4"),
  milwaukee: clerk("SO2026-0027187", "2DB03E0C-6C80-F111-AB0E-001DD80216AA"),
  adu: clerk("SO2024-0008918", "54028B60-C4FC-EE11-A1FE-001DD804AF4C"),
  /** The height and side-space limits. SO2024-0008918 leaves them as they were. */
  adu2020: clerk("SO2020-2850", "C305F7EA-E10D-ED11-82E3-001DD80698CB"),
  aduAreas: clerk("SO2026-0022453", "DC280955-64F2-F011-8406-001DD8080B41"),
  todStreets: clerk("SO2026-0025391", "275AD0C6-BE53-F111-BEC6-001DD8033B18"),
  /** Added W Lawrence and W Belmont on December 8, 2026. */
  todLawrence: clerk("SO2026-0026237", "A93BFA28-B069-F111-A823-001DD80F48C2"),
  transitUnits: clerk("SO2022-2000", "A1F5315A-23F4-ED11-A7C6-001DD806ACE0"),
  aro: clerk("SO2021-1226", "DC9684FE-E10D-ED11-82E3-001DD80693B4"),
};
export const ADU_APPLICATIONS: RuleSource = { label: "City ADU applications", url: "https://data.cityofchicago.org/d/j4h8-ug9m" };
/** The demolition fee and the tenants' right to buy both stop after this day unless City Council extends them. */
const PILOTS_END = "2029-12-31";

const n = (value: number) => value.toLocaleString("en-US");
const homesText = (count: number) => `${count} ${count === 1 ? "home" : "homes"}`;
const district = (lot: Lot, name: RegExp) => !!lot?.specialDistricts.some((d) => name.test(d.name));
export const in606 = (lot: Lot) => district(lot, /Predominance of the Block/i);
export const inPilsen = (lot: Lot) => district(lot, /Pilsen/i);
const zone = (zoning: string | null | undefined) => (zoning ?? "").toUpperCase().replace(/\s/g, "");
const isRS3 = (zoning: string | null | undefined) => /^RS-?3$/.test(zone(zoning));
const isRT35 = (zoning: string | null | undefined) => /^RT-?3\.5$/.test(zone(zoning));
const PILSEN_ZONES = /^(RT-?4A?$|RM|B|C[123])/;

/** Whether a rule here turns on what already stands on the block. */
export const needsSideCount = (zoning: string | null | undefined, lot: Lot) =>
  isRS3(zoning) || (in606(lot) && isRT35(zoning)) || (inPilsen(lot) && PILSEN_ZONES.test(zone(zoning)));

/**
 * Whether a share of the lots is over a limit. County records are not a zoning survey, so the answer
 * must survive one lot being recorded wrongly. Otherwise it is too close to call.
 */
export function shareOver(lots: number, sure: number, unclear: number, limit: number, atLeast = false): "yes" | "no" | "close" {
  if (lots < 5) return "close";
  const over = (count: number) => atLeast ? count / lots >= limit : count / lots > limit;
  if (over(sure - 1)) return "yes";
  return over(Math.min(lots, sure + unclear + 1)) ? "close" : "no";
}
const severalOn = (side: BlockLots) => side.twoHomes + side.threePlus + side.severalHomes;
const sideText = (block: BlockFacts) => `${block.from} to ${block.to} ${block.street}, this side of the street, between ${block.crossStreets[0]} and ${block.crossStreets[1]}`;
/** The block is undefined while it is still being counted and null when it could not be. */
const uncounted = (block: BlockFacts | null | undefined) => block === undefined ? "Checking…" : "Could not be counted";
const CLOSE = " One lot recorded differently would change the answer.";
const unsure = (side: BlockLots) => side.unclear ? ` The county record is unclear on ${side.unclear}.` : "";

export const TWO_FLAT_LOT_AREA = 1500;
/** Section 17-2-0303-B: an RS-3 lot may hold a two-flat at 1,500 sq ft per home instead of 2,500. */
export function twoFlatRule(zoning: string | null | undefined, lot: Lot, block?: BlockFacts | null): { applies: "yes" | "no" | "close" | "unknown"; why: string } | null {
  if (!isRS3(zoning)) return null;
  if (in606(lot)) return { applies: "yes", why: "Every RS-3 lot in the Predominance of the Block (606) District qualifies." };
  const side = block?.side;
  if (!side && block === undefined) return { applies: "unknown", why: "Counting the homes on this side of the block." };
  if (!side) return { applies: "unknown", why: "It depends on whether 60% of the lots on this side of the block already hold more than one home. The block could not be counted." };
  const applies = shareOver(side.lots, severalOn(side), side.unclear, 0.6, true);
  return { applies, why: `It needs 60% of the lots on this side of the block to hold more than one home. County records show ${severalOn(side)} of ${side.lots}.${unsure(side)}${applies === "close" ? CLOSE : ""}` };
}

export type NewHome = "Detached House" | "Two-Flat";
export interface NewHomeRule { /** Which new homes the rule stops here. */ stops: NewHome[]; why: string }
/**
 * Sections 17-2-0303-B.3 and B.4 and 17-3-0307: near transit in a Community Preservation Area, a new house (and in RM, B
 * and C districts a new two-flat) is prohibited unless nothing larger fits. Null when the rule does not reach this district.
 * "unknown" when the City's map or the lot size could not be read.
 */
export function newHomeRule(zoning: string | null | undefined, lot: Pick<LotRules, "aro"> | null | undefined, transitServed: boolean | null | undefined, lotSf: number | null): NewHomeRule | "unknown" | null {
  const code = zone(zoning).replace(/A$/, ""), rt = /^RT/.test(code), per = ZONING_LIMITS[code]?.lotAreaPerUnit;
  if (!/^(RT|RM|B[123]|C[123])-?\d/.test(code) || !per) return null;
  if (transitServed === false || (lot?.aro && lot.aro !== "preservation")) return { stops: [], why: "" };
  if (transitServed == null || !lot?.aro || !lotSf) return "unknown";
  const homes = Math.floor(lotSf / per);
  const stops: NewHome[] = rt ? (homes >= 2 ? ["Detached House"] : []) : homes >= 3 ? ["Detached House", "Two-Flat"] : homes === 2 ? ["Detached House"] : [];
  const fits = homes >= 3 && !rt ? "a building of 3 or more units" : "a two-flat";
  return { stops, why: `This lot is near transit in a Community Preservation Area, where the zoning code stops a new ${stops.length ? stops.map((s) => s === "Detached House" ? "single-family house" : "two-flat").join(" or ") : "single-family house"} when something larger fits. ${stops.length
    ? `At ${n(per)} sq ft of lot per unit, this ${n(lotSf)} sq ft lot has room for ${fits}.` : `This ${n(lotSf)} sq ft lot has room for one unit, so a new house is still allowed.`}` };
}

export interface LotRulesInput {
  zoning: string | null | undefined;
  lot: Lot;
  lotSf: number | null;
  homes: number | null;
  block?: BlockFacts | null;
  today?: string;
  /** Near transit on the City's map. Null when the map could not be read. */
  transitServed?: boolean | null;
}

/** Says what the district is before any of its rules, so an answer never comes out of nowhere. */
export function districtIntro(lot: Lot): string | null {
  if (in606(lot)) return "This lot is in the Predominance of the Block (606) District, an area around the 606 trail. City Council made it to slow the loss of lower-cost homes in two-flats and small apartment buildings. It limits where those can be replaced by a new single-family house, and it adds a fee for tearing a home down. Here is each rule, and what it means for this lot.";
  if (inPilsen(lot)) return "This lot is in Pilsen's special district. City Council made it to keep the neighborhood's multi-unit buildings. It limits where a new house or two-flat can be built, and it adds a fee for tearing a home down. Here is each rule, and what it means for this lot.";
  return null;
}

/** What the special districts mean for this lot, worked out rather than left for the reader to ask. */
export function specialDistrictRules(input: LotRulesInput): RuleRow[] {
  const near = newHomeRule(input.zoning, input.lot, input.transitServed, input.lotSf);
  return [...districtRows(input), ...(near && near !== "unknown" && near.stops.length ? [{
    key: "new-house-transit", rule: near.stops.length > 1 ? "Building a new house or two-flat" : "Building a new single-family house", answer: "Not allowed",
    why: `${near.why} This is about a new one, not one already standing.`, source: ORDINANCES.transitUnits,
  }] : [])];
}
function districtRows({ zoning, lot, lotSf, homes, block, today = new Date().toISOString().slice(0, 10) }: LotRulesInput): RuleRow[] {
  const north = in606(lot), pilsen = inPilsen(lot);
  if (!north && !pilsen) return [];
  const rows: RuleRow[] = [];
  const side = block?.side ?? null;
  const twoFlatFits = lotSf == null ? null : lotSf >= 2 * TWO_FLAT_LOT_AREA;

  if (north && isRS3(zoning)) rows.push({
    key: "two-flat", rule: "Two-flat",
    answer: twoFlatFits == null ? "Lot size not on record" : twoFlatFits ? "The lot is big enough" : "The lot is too small",
    why: `This district asks for 1,500 sq ft of lot per home, not the usual 2,500, for a two-flat.${lotSf ? ` This lot is ${n(lotSf)} sq ft; a two-flat needs 3,000.` : ""}`,
    source: ORDINANCES.twoFlat,
  });
  if (north && (isRS3(zoning) || isRT35(zoning))) {
    const percent = isRS3(zoning) ? 50 : 40;
    const over = side ? shareOver(side.lots, severalOn(side), side.unclear, percent / 100) : null;
    const noTwoFlat = isRS3(zoning) && twoFlatFits === false;
    rows.push({
      key: "new-house", rule: "Building a new single-family house",
      answer: noTwoFlat ? "Allowed: a two-flat does not fit" : over == null ? uncounted(block) : over === "yes" ? "Not allowed" : over === "no" ? "Allowed" : "Too close to call",
      why: `The rule: a new single-family house can't be built where more than ${percent}% of the lots on that side of the block hold more than one home.${block && side
        ? ` Here: County records show ${severalOn(side)} of ${side.lots}, from ${sideText(block)}${over === "no" ? ", so the rule does not stop a new house" : over === "yes" ? ", so the rule stops a new house" : ""}.${unsure(side)}${over === "close" ? CLOSE : ""}` : ""} A house already standing can stay.`,
      source: ORDINANCES.block606,
    });
  }
  if (pilsen && PILSEN_ZONES.test(zone(zoning))) {
    const small = side ? side.oneHome + side.twoHomes : 0;
    const over = side ? shareOver(side.lots, small, side.unclear + side.severalHomes + side.vacant, 0.5) : null;
    rows.push({
      key: "new-house", rule: "Building a new house or two-flat",
      answer: over == null ? uncounted(block) : over === "yes" ? "Allowed" : over === "no" ? "Not allowed" : "Too close to call",
      why: `The rule: a new house or two-flat can be built only where more than 50% of the lots on that side of the block already hold one.${block && side
        ? ` Here: County records show ${small} of ${side.lots}, from ${sideText(block)}.${side.vacant ? ` ${side.vacant} vacant, which the builder may count either way.` : ""}${over === "close" ? CLOSE : ""}` : ""}`,
      source: ORDINANCES.pilsen,
    });
  }
  if (today <= PILOTS_END) {
    rows.push({
      key: "demolition", rule: "Tearing down a home",
      answer: homes == null ? "$60,000, or $20,000 a home" : homes === 0 ? "No fee without a home" : homes <= 2 ? "$60,000 fee" : `$${n(homes * 20_000)} fee`,
      why: `A City fee on top of the normal permits, charged only here and in ${north ? "Pilsen" : "the 606 area"}: $60,000 for a house, townhouse or two-flat, or $20,000 per home for a larger building or coach house. Two exceptions: half the new homes are set aside for households at or below 60% of the area's median income, or the City or a court ordered it torn down as dangerous. Rebuilding your own house still pays. In effect through 2029.`,
      source: ORDINANCES.changes2024, also: ORDINANCES.demolition2021,
    });
    if (north) rows.push({
      key: "tenants", rule: "Selling with tenants in place",
      answer: "Tenants can buy first",
      why: homes != null && homes > 4
        ? "Applies if any home is rented. Tenants and the City get 60 days' notice before listing. Tenants then have 90 days to respond to an offer and 120 to close."
        : `Applies if any home is rented. Tenants and the City get 30 days' notice before listing. Tenants then have ${homes == null ? "15 to 30" : homes <= 2 ? "15" : "30"} days to respond to an offer and 60 to close. An owner's own home with no tenant is not covered.`,
      source: ORDINANCES.twoFlat,
    });
  }
  return rows;
}

export interface AduInput {
  zoning: string | null | undefined;
  /** From the City's map of approved RS areas. */
  aduZone?: string | null;
  limitations?: string | null;
  mapAnswered: boolean;
  homes: number | null;
  yearBuilt: number | null;
  block?: BlockFacts | null;
  layout?: LotLayout | null;
  year?: number;
}
export interface AduAnswer {
  allowed: "yes" | "no" | "conditional" | "unknown";
  answer: string;
  why: string;
  rows: RuleRow[];
}

/** One more home for one existing home, otherwise 33% of them, rounded to the nearest whole home. */
export const conversionUnits = (homes: number) => homes < 1 ? 0 : homes === 1 ? 1 : Math.round((homes * 33) / 100);

/** Whether a garden unit or coach house can be added, under the rules in effect since April 1, 2026. */
export function aduRules({ zoning, aduZone, limitations, mapAnswered, homes, yearBuilt, block, layout, year = new Date().getFullYear() }: AduInput): AduAnswer {
  const code = zone(zoning);
  const none = (allowed: "no" | "unknown", answer: string, why: string): AduAnswer => ({ allowed, answer, why, rows: [] });
  if (/^PD/.test(code)) return none("unknown", "Set by the planned development", "Its own ordinance decides.");
  const rs = /^RS/.test(code), business = /^(B[123]|C[12])/.test(code);
  if (rs && !aduZone) return mapAnswered
    ? none("no", "No", `${zoning} lots qualify only inside a City-approved area, and this one is outside.`)
    : none("unknown", "Could not be checked", "RS lots qualify only inside a City-approved area, and the City's map did not answer.");
  if (!rs && !/^R[TM]/.test(code) && !business) return none("no", "No", `Not allowed in ${zoning}.`);

  const limits = rs ? (limitations ?? "").toLowerCase() : "";
  const cap = /annual/.test(limits) ? ({ "1": 1, "2": 2, "3": 3 } as Record<string, number>)[code.replace(/^RS-?/, "")[0]] ?? null : null;
  const age = yearBuilt ? year - yearBuilt : null;
  const more = homes == null ? null : conversionUnits(homes);
  const byRight = /^B2/.test(code) || !business;
  const rows: RuleRow[] = [];
  rows.push({
    key: "inside", rule: "Unit inside the building, such as a garden unit",
    answer: age != null && age < 20 ? "Not yet" : more == null ? "Homes not on record" : more === 0 ? "None" : age == null ? `${more} more, if built 20+ years ago` : `${more} more`,
    why: `The building must be 20 years old${yearBuilt ? `; this one dates from ${yearBuilt}` : ""}. ${homes === 1 ? "A one-home building can add one." : `The number can grow by 33%${homes ? `, from ${homesText(homes)}` : ""}.`} No extra lot area or parking needed.${byRight ? "" : " By right on upper floors. Below the second floor, by right only if 40% of the street front stays commercial; otherwise a special use."}`,
    source: ORDINANCES.adu,
  });
  rows.push({
    key: "coach", rule: "Coach house", answer: "1, with one home",
    why: `Needs 15 feet between the two buildings, or 10 with City approval on a lot under 125 feet deep.${business ? " Must sit in the rear 30 feet of the lot." : ""} No extra lot area needed. It must sit 2 feet off the rear lot line on an alley, unless it is 10 feet from the alley's center. Removing parking the main building must have needs City approval.${layout === undefined ? "" : ` ${spaceBehind(layout)}`}`,
    source: ORDINANCES.adu,
  });
  rows.push({
    key: "size", rule: "Coach house size", answer: "Up to 22 feet tall",
    why: "The City removed the old 700 square foot limit in April 2026. At least one side must keep 3 feet open to the lot line, unless it faces a street or alley.",
    source: ORDINANCES.adu2020,
  });
  rows.push({
    key: "far", rule: "Counts toward the floor-area limit?", answer: "Coach house: no",
    why: "A coach house can go beyond the lot's floor-area maximum. The ordinance gives no such exception for a unit inside the building.",
    source: ORDINANCES.adu,
  });
  const adu = block?.adu;
  if (cap != null) rows.push({
    key: "cap", rule: "Yearly limit on this block",
    answer: !adu ? `${cap} a year` : adu.approved >= cap ? `Full for ${adu.year}` : `${cap - adu.approved} of ${cap} left in ${adu.year}`,
    why: `The City pre-approves up to ${cap} a year on both sides of an ${zoning} block here.${adu ? ` It has approved ${adu.approved} so far${adu.waiting ? `, with ${adu.waiting} waiting` : ""}.` : block === undefined ? " Checking this year's count." : " This year's count could not be checked."}`,
    source: adu ? ADU_APPLICATIONS : ORDINANCES.aduAreas,
  });
  else rows.push({
    key: "cap", rule: "Yearly limit on this block", answer: "No limit",
    why: `Block limits apply only in some RS areas, and this lot is not in one.${adu ? ` The City has pre-approved ${adu.approved} on this block in ${adu.year}.` : ""}`,
    source: adu ? ADU_APPLICATIONS : ORDINANCES.aduAreas,
  });
  if (/owner/.test(limits) && (homes == null || homes === 1)) rows.push({
    key: "owner", rule: "Owner must live there", answer: homes === 1 ? "Yes" : "If it is a single-family house",
    why: "In this area, the owner of a single-family house must live in it when applying.", source: ORDINANCES.aduAreas,
  });
  if (/adjustment/.test(limits)) rows.push({
    key: "adjustment", rule: "Extra approval", answer: "Yes",
    why: "This area also needs an administrative adjustment from the Zoning Administrator.", source: ORDINANCES.aduAreas,
  });
  rows.push({
    key: "labor", rule: "Apprenticeship labor rule", answer: "Coach house only",
    why: "The contractor on a new coach house must take part in a U.S. Labor Department registered apprenticeship program. It does not cover a unit inside the building.",
    source: ORDINANCES.adu,
  });
  if (more == null || more + 1 >= 2) rows.push({
    key: "affordable", rule: "Adding two or more", answer: "Half are rent-limited",
    why: "Half of the added homes, rounded down, must rent at a price set for 60% of area median income for 30 years. Adding one has no rent limit.", source: ORDINANCES.adu,
  });
  rows.push({ key: "short", rule: "Short-term rental", answer: "Not allowed", why: "An added home cannot be rented like an Airbnb.", source: ORDINANCES.adu });
  const where = rs ? `This ${zoning} lot is inside a City-approved area (${aduZone}).` : `Allowed throughout the city in ${code.replace(/-?\d.*$/, "") || zoning} districts.`;
  return { allowed: business && !byRight ? "conditional" : "yes", answer: "Yes", why: where, rows };
}

type AduFacts = { zoning?: string | null; aduZone?: string | null; aduZoneLimitations?: string | null; aduCheck?: { status: string } | null };
/** The answer for a saved location, with whatever is known about the building and block. */
export const aduFor = (facts: AduFacts, known: Partial<Pick<AduInput, "homes" | "yearBuilt" | "block" | "layout">> = {}): AduAnswer => aduRules({
  zoning: facts.zoning, aduZone: facts.aduZone, limitations: facts.aduZoneLimitations, mapAnswered: facts.aduCheck?.status !== "unknown",
  homes: known.homes ?? null, yearBuilt: known.yearBuilt ?? null, block: known.block, layout: known.layout,
});

/** The same rows as plain lines, for the Insight Report and the chat. */
export const ruleLines = (rows: RuleRow[]) => rows.map((r) => `  ${r.rule}: ${r.answer}. ${r.why} (Source: ${[r.source, ...(r.also ? [r.also] : [])].map((s) => `${s.label}, ${s.url}`).join("; ")})`);

type AroArea = NonNullable<LotRules["aro"]>;
/** Section 2-44-085: the share of rental units that must be affordable, the usual option in each kind of area. */
const ARO_SHARE: Record<AroArea, number> = { downtown: 20, inclusionary: 20, preservation: 20, "low-moderate": 10 };
export const ARO_NAME: Record<AroArea, string> = { downtown: "Downtown", inclusionary: "an Inclusionary Area", preservation: "a Community Preservation Area", "low-moderate": "a Low-Moderate Income Area" };
/** Any lot zoned D is downtown for this rule, whatever community area it is in. */
export const aroArea = (zoning: string | null | undefined, lot: Pick<LotRules, "aro"> | null | undefined): AroArea | null => /^D[CXRS]-?\d/.test(zone(zoning)) ? "downtown" : lot?.aro ?? null;
/** A fraction of half or more adds a unit. A smaller one is paid as a fee. */
export const aroUnits = (units: number, area: AroArea) => Math.floor(Math.round(units * ARO_SHARE[area]) / 100 + 0.5);

/**
 * What City Council can approve beyond as-of-right, and the affordable units that come with it. Both rules start at
 * 10 units, so a smaller lot gets no rows. These numbers are never as-of-right and must not be shown as if they were.
 */
export function approvalRules({ zoning, lot, transitServed, lotSf, homesAllowed }: {
  zoning: string | null | undefined; lot: Pick<LotRules, "aro"> | null | undefined; transitServed: boolean; lotSf: number | null; homesAllowed: number | null;
}): RuleRow[] {
  if (!lotSf || homesAllowed == null) return [];
  const rows: RuleRow[] = [], area = aroArea(zoning, lot);
  const most = transitServed && /^([BC][123]|D[CXRS])-?3$/.test(zone(zoning)) ? Math.floor(lotSf / 300) : 0;
  if (most >= 10 && most > homesAllowed) rows.push({
    key: "transit-units", rule: "More units near transit", answer: `Up to ${most}`,
    why: `As-of-right the lot size allows ${homesAllowed}. City Council can approve one unit per 300 sq ft of lot here, and 4 times the lot in floor area instead of 3, when every required affordable unit is in the building. With half of them in the building it is ${Math.floor(lotSf / 350)} units and 3.5 times.`,
    source: ORDINANCES.transitUnits,
  });
  const units = Math.max(most, homesAllowed);
  if (units >= 10 && area) rows.push({
    key: "aro", rule: "Affordable units at 10 or more", answer: `${ARO_SHARE[area]}% of rentals`,
    why: `This lot is ${area === "downtown" ? "downtown" : `in ${ARO_NAME[area]}`}. The rule applies when a project of 10 or more units needs a zoning change, City land or City money${rows.length ? ", so it comes with the extra units above" : ""}. On ${units} rental units that is ${aroUnits(units, area)}, priced on average for 60% of area median income. At least a quarter of them must be in the building; up to half can be paid as a City fee instead. Building only what zoning already allows does not trigger it.`,
    source: ORDINANCES.aro,
  });
  return rows;
}
