import type { ZoningAnswer } from "./specialDistricts";

/**
 * What is operating at a property today, from the City's business licenses, and whether the City's records show it may
 * stay where zoning no longer allows it.
 */
export interface CurrentUse {
  /** The City's name for the use, as in the zoning tables. */
  use: string;
  name: string;
  /** First license for this use here, whoever held it. */
  since: string;
  /** The first record is a renewal, so the use is older than the City's file. */
  sinceBeforeRecords: boolean;
  /** The last day of the license in force. */
  through: string;
  /** The longest stretch with no license for this use, or null when there was none beyond a late renewal. */
  gap: { from: string; to: string; months: number } | null;
}

/** One license, by the activity on it, or by its old name where the City listed no activity. Null when that does not settle the use. */
export function useOfLicense(license: string | null | undefined, activity: string | null | undefined): string | null {
  const l = license ?? "", a = activity ?? "", has = (p: RegExp) => p.test(a);
  if (/^Filling Station/i.test(l) || has(/Fuel Filling Station/i)) return "Gas Station";
  if (/^Hotel\b/i.test(l) || has(/^Hotel - |\| Hotel - /i)) return "Hotel / Motel";
  if (/^Tavern/i.test(l)) return "Tavern / Bar";
  if (/^Day Care Center/i.test(l) || has(/Care for, Children/i)) return "Day Care Center";
  if (/^Long-Term Care/i.test(l) || has(/Long Term Care Facility/i)) return "Nursing Home / Skilled Nursing Care";
  if (/^Motor Vehicle Repair.*(Engine)/i.test(l) || has(/Motor Vehicle Repair -\s+Engine/i)) return "Auto Repair (Major) / Body Shop";
  if (has(/Motor Vehicle Repair - No Engine/i)) return "Auto Repair (Minor)";
  if (/^Veterinary Hospital/i.test(l) || has(/Veterinary Hospital/i)) return "Animal Hospital / Veterinary";
  if (has(/Dining on Premises|Food Prepared Onsite/i)) return "Restaurant (No Liquor)";
  // A grocery store with a liquor license holds this one too, so it only counts beside no food license.
  if (/^Package Goods/i.test(l)) return "Liquor Store (Package Goods)";
  if (has(/Hair Services|Hair, Nail/i)) return "Hair Salon / Barbershop";
  if (has(/Nail Services/i)) return "Nail Salon";
  if (/^Massage Establishment/i.test(l) || has(/Full Body Massage/i)) return "Spa / Massage";
  if (has(/Health Club|Fitness Classes/i)) return "Health Club / Gym";
  if (has(/Tattoo/i)) return "Body Art Services (Tattoo, Piercing)";
  if (has(/Animal Grooming/i)) return "Animal Grooming / Pet Store";
  if (has(/Laundromat|Dry Cleaning/i)) return "Laundromat / Dry Cleaner (Drop-off)";
  if (has(/Automatic Car Wash/i)) return "Car Wash";
  if (has(/For a Fee - Available and Advertised to the Public/i)) return "Parking Garage (Non-Accessory)";
  return null;
}
/** Uses that hold several licenses under one roof are read by the one that defines the place. */
const FIRST = ["Gas Station", "Hotel / Motel", "Tavern / Bar", "Day Care Center", "Nursing Home / Skilled Nursing Care", "Restaurant (No Liquor)", "Auto Repair (Major) / Body Shop"];
export const mainUse = (uses: string[]) => FIRST.find((u) => uses.includes(u)) ?? (uses.length === 1 ? uses[0] : null);
/** A gas station or hotel is the property, whatever else is licensed inside it. */
export const WHOLE_PROPERTY = ["Gas Station", "Hotel / Motel"];
/** The same kind of business for zoning history, with or without a liquor license. */
export const sameUse = (a: string, b: string) => a === b || (/^Restaurant/.test(a) && /^Restaurant/.test(b));

export const NONCONFORMING_MONTHS = 18;
/** Chicago's zoning code took its present form on this day. A use older than it was not opened under today's rules. */
const CODE_BEGAN = "2004-11-01";
const month = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
const an = (use: string) => {
  const plain = use.replace(/ \(.*\)/, "").split(" / ")[0].toLowerCase().replace(/^auto repair$/, "auto repair shop");
  return `${/^[aeiou]/.test(plain) ? "an" : "a"} ${plain}`;
};
/** A special use the Zoning Board granted here for this kind of business, from the property's zoning history. */
export interface Approval { date: string; id: string | null }
export function approvalFor(use: string, items: { date?: string; title?: string; description?: string; status?: string; decision?: string; ordinanceId?: string }[] | null | undefined): Approval | null {
  const word = use.replace(/ \(.*\)/, "").split(" / ")[0].toLowerCase().split(" ").filter((w) => w.length > 3 || w === "gas")[0];
  const hit = (items ?? []).filter((i) => (/-S$/i.test(i.ordinanceId ?? "") || /special use/i.test(`${i.title} ${i.description}`)) && /^(?!.*\b(?:not|denied|partial)\b).*(?:grant|approv)/i.test(`${i.status ?? ""} ${i.decision ?? ""}`)
    && !!word && `${i.title} ${i.description}`.toLowerCase().includes(word)).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  return hit ? { date: String(hit.date).slice(0, 10), id: hit.ordinanceId ?? null } : null;
}
export const ZONING_CHECK_LINK = "https://www.chicago.gov/city/en/depts/bacp/supp_info/zoning.html";
export const NONCONFORMING_LINK = "https://codelibrary.amlegal.com/codes/chicago/latest/chicagozoning_il/0-0-0-52186";

/**
 * The answer for a use that is already here. Zoning that no longer allows a use lets it stay if it was legal when it
 * opened and has not stopped for 18 months in a row (17-15-0304). A lapsed license counts as stopping, and the City
 * checks zoning before it licenses a business, so its own license file settles both halves.
 */
export function settleExisting(use: string, answer: ZoningAnswer, here: CurrentUse | null | undefined, approval: Approval | null = null, zoning?: string | null): ZoningAnswer {
  if (!here || !sameUse(use, here.use) || answer.byBlock || (answer.permission !== "not_allowed" && answer.permission !== "special_use")) return answer;
  const since = here.sinceBeforeRecords ? `${here.since.slice(0, 4)} or earlier` : month(here.since);
  const now = `${here.name} is licensed here through ${month(here.through)}. The City has licensed ${an(use)} here since ${since}`;
  if (approval && (!here.gap || here.gap.months < NONCONFORMING_MONTHS || approval.date.slice(0, 4) >= here.gap.from.slice(0, 4))) return { ...answer, existing: "here",
    message: `${now}. The Zoning Board granted a special use for it${/^\d{4}/.test(approval.date) ? ` in ${approval.date.slice(0, 4)}` : ""}${approval.id ? ` (case ${approval.id})` : ""}, so it has its own approval to be here. It is in the zoning history below.` };
  if (here.gap && here.gap.months >= NONCONFORMING_MONTHS) return { ...answer, existing: "unsettled",
    message: `${now}, but shows none from ${month(here.gap.from)} to ${month(here.gap.to)}. A gap of 18 months or more ends grandfathering, so the right to stay has to come from an approval after that gap. What would settle it: the zoning approval behind the license issued in ${month(here.gap.to)}.` };
  const old = here.sinceBeforeRecords || here.since < CODE_BEGAN;
  const why = `${now}${here.gap ? `, with no gap of 18 months or more (the longest was ${here.gap.months} months)` : ", with no gap"}. The City checks zoning before it licenses a business.`;
  // 17-15-0106: the right runs with the land. 17-15-0303-B3: a business in a residential district needs a variation to grow.
  // 17-13-1003-Z: a tavern in a residential district is the exception. A new operator's license needs City Council approval.
  const tavern = use === "Tavern / Bar" && /^R/i.test(zoning ?? "");
  const rule = tavern ? "The current operator can keep going, unless it closes or goes without a license for 18 months in a row. A new operator needs a new license, and for a tavern in a residential district City Council has to approve that. A buyer who plans to run it should make the offer depend on that approval."
    : "That right stays with the property, so a new owner or tenant keeps it, unless the use stops or goes without a license for 18 months in a row.";
  const grow = /^R/i.test(zoning ?? "") ? " Expanding it would need a variation from the Zoning Board." : "";
  if (answer.permission === "special_use") return { ...answer, existing: "here", message: `${why} A new one would need a special use. ${rule}` };
  return { ...answer, existing: "grandfathered", message: `${why} ${old ? "The use is older than today's zoning code." : "It was approved then, and today's zoning would not allow a new one."} ${rule}${grow}` };
}

/** What the ruling means for an offer. Written by the site from the license record and the code, never by the AI. */
export function existingUseFinding(use: string, ruling: ZoningAnswer, here: CurrentUse, zoning?: string | null) {
  if (!ruling.existing) return null;
  const what = use === "Tavern / Bar" ? "tavern" : use.split(" / ")[0].toLowerCase();
  const sources = ["Business License History", "Zoning"];
  if (ruling.existing === "unsettled") return here.gap && { status: "yellow" as const, sources,
    title: `Confirm the ${what[0].toUpperCase()}${what.slice(1)} Can Stay Before You Remove Contingencies`,
    body: `The City shows no license here for ${here.gap.months} months, from ${month(here.gap.from)} to ${month(here.gap.to)}. A gap of 18 months or more ends grandfathering. If you plan to keep it a ${what}, make your offer depend on seeing the zoning approval behind the license issued after that gap.` };
  if (ruling.existing !== "grandfathered") return null;
  if (use === "Tavern / Bar" && /^R/i.test(zoning ?? "")) return { status: "yellow" as const, sources,
    title: "Grandfathered In, but a New Tavern License Needs City Council Approval",
    body: `The tavern is grandfathered in, so it can keep running where today's zoning would not allow a new one. The license does not come with the building, though. If you plan to run it as a tavern, you need your own license, and in a residential district City Council has to approve it. Make the offer contingent on that approval, and don't let the tavern sit unlicensed for 18 months.` };
  return { status: "green" as const, sources,
    title: `Grandfathered In: The ${what[0].toUpperCase()}${what.slice(1)} Can Stay With a New Owner`,
    body: `Today's zoning would not allow a new one here, but this one can stay and a new owner keeps that right. It ends if the use stops, or goes without a license, for 18 months in a row. Keep that clock in mind if you plan to close it and renovate.${what === "tavern" ? " You still need your own liquor license." : ""}` };
}
