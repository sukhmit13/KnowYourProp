import { bathLabel, rentWhere, sameBaths } from "@shared/rentByType";
import type { ListedRent } from "@shared/listedRents";

export interface RentSuggestion { kind: "roll" | "past" | "nearby" | "hud"; monthly: number; beds: number | null; text: string; /** The seller's hope, not a rent anyone paid or asked. */ projected?: boolean; unplaced?: boolean }
export interface HomeRent { name: string; beds: number | null; suggestions: RentSuggestion[]; start: RentSuggestion | null }
interface PastListing { unit?: string | null; matchScope?: "unit" | "building"; price?: number | null; bedrooms?: number | null; listedDate?: string | null; removedDate?: string | null }

/** A listing older than a year, like any other asking rent on the site, is offered as a suggestion but never filled in. */
export const PAST_RENT_MONTHS = 12;
const monthOf = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" });
const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase().replace(/^(unit|apt|#)\s*/, "") === (b ?? "").trim().toLowerCase().replace(/^(unit|apt|#)\s*/, "");

/**
 * What each home could rent for, best evidence first: the rent roll in the listing, then what this exact address was
 * last advertised at, then homes with the same number of bedrooms nearby, then HUD's figure. With no bedroom count,
 * nothing nearby is offered: picking a size for the reader is how a two-bedroom ended up with a studio's rent.
 */
export function rentSuggestions({ homes, isCondo, roll, history, nearby, zip, zipCode, hud, totalBeds, baths, bedsChosen = {}, now = Date.now() }: {
  homes: number; isCondo: boolean; roll?: ListedRent[] | null; history?: PastListing[] | null;
  nearby?: { kind?: "apartments" | "houses"; radiusMiles?: number; byBedroom?: any[] } | null; zip?: { byBedroom?: any[] } | null; zipCode?: string | null;
  hud?: { rents?: Record<string, number | null | undefined>; year?: number | string } | null;
  /** Bedrooms the Assessor records for the whole property. */
  totalBeds?: number | null; baths?: number | null; bedsChosen?: Record<number, number>; now?: number;
}): HomeRent[] {
  const rolled = (roll ?? []).filter(row => Number(row.monthlyRent) > 0);
  // Another unit's rent says nothing certain about this condo.
  const past = (history ?? []).filter(item => Number(item.price) > 0 && (item.listedDate || item.removedDate) && !(isCondo && item.matchScope !== "unit"))
    .map(item => ({ ...item, date: String(item.listedDate || item.removedDate) })).sort((a, b) => b.date.localeCompare(a.date));
  const units: string[] = [];
  for (const item of past) if (item.unit && !units.some(unit => same(unit, item.unit))) units.push(item.unit);
  const even = totalBeds && totalBeds % homes === 0 ? totalBeds / homes : null;
  const unused = new Set(units);

  // A unit no source names gets the first number that no other unit has.
  const spare = Array.from({ length: homes * 2 }, (_, i) => String(i + 1)).filter((n) => ![...units, ...rolled.map((r) => r.unit)].some((name) => name && same(name, n)));

  return Array.from({ length: homes }, (_, index) => {
    const row = rolled.length <= homes ? rolled[index] : undefined;
    const unit = row?.unit ?? (homes > 1 ? units.find(name => unused.has(name) && !rolled.some(r => same(r.unit, name))) : null) ?? null;
    if (unit) unused.delete(unit);
    // With one home every listing at the address is this home. With several, only a listing that names the unit is.
    const mine = homes === 1 ? past : unit ? past.filter(item => same(item.unit, unit)) : [];
    const listed = mine[0];
    const beds = bedsChosen[index] ?? row?.beds ?? listed?.bedrooms ?? even;
    const suggestions: RentSuggestion[] = [];
    if (row) suggestions.push({ kind: "roll", monthly: Number(row.monthlyRent), beds: row.beds ?? null, ...(row.basis === "projected" ? { projected: true } : {}),
      text: row.basis === "current" ? "rent paid now, from the listing" : row.basis === "projected" ? "projected in the listing, not being paid" : "stated in the listing" });
    for (const item of mine.slice(0, 2)) suggestions.push({ kind: "past", monthly: Number(item.price), beds: item.bedrooms ?? null, text: `advertised here in ${monthOf(item.date)}` });
    // An advert for the building that names no unit could be any of its homes: offered, never filled in.
    if (homes > 1 && !mine.length) for (const item of past.filter(p => !p.unit && (beds == null || p.bedrooms == null || p.bedrooms === beds)).slice(0, 2)) {
      suggestions.push({ kind: "past", monthly: Number(item.price), beds: item.bedrooms ?? null, unplaced: true, text: `advertised in this building in ${monthOf(item.date)}, unit not named` });
    }
    if (beds != null) {
      const size = beds === 0 ? "studios" : `homes with ${beds} bedroom${beds === 1 ? "" : "s"}`;
      const kind = nearby?.kind ? size.replace(/^homes/, nearby.kind) : size;
      const sized = nearby?.byBedroom?.find(r => Number(r.bedrooms) === beds && Number(r.medianRent) > 0);
      // Baths are on record for the whole building, so they only describe a single home.
      const near = sized && homes === 1 ? sameBaths(sized, baths) : sized;
      const area = zip?.byBedroom?.find(r => Number(r.bedrooms) === beds && Number(r.medianRent) > 0);
      if (near) suggestions.push({ kind: "nearby", monthly: Number(near.medianRent), beds, text: `middle of ${near.totalListings} ${kind}${near.baths ? ` and ${bathLabel(near.baths)}` : ""} for rent${near.pastYear ? " in the past year" : ""}${" "}${rentWhere(near, near.radiusMiles ?? nearby?.radiusMiles)}` });
      else if (area) suggestions.push({ kind: "nearby", monthly: Number(area.medianRent), beds, text: `middle of ${area.totalListings} ${size} for rent in ${zipCode ?? "the ZIP"}` });
      const fair = Number(hud?.rents?.[["efficiency", "oneBed", "twoBed", "threeBed", "fourBed"][beds]]);
      if (fair > 0) suggestions.push({ kind: "hud", monthly: fair, beds, text: "HUD fair market rent, utilities included" });
    }
    const recent = listed && now - Date.parse(listed.date) <= PAST_RENT_MONTHS * 30.5 * 86_400_000;
    const start = suggestions.find(s => s.kind === "roll" && !s.projected) ?? (recent ? suggestions.find(s => s.kind === "past" && !s.unplaced) : undefined)
      ?? suggestions.find(s => s.kind === "nearby") ?? suggestions.find(s => s.kind === "roll" || s.kind === "hud") ?? null;
    return { name: homes === 1 ? (isCondo ? "This condo" : "This home") : unit ? `Unit ${unit.replace(/^(unit|apt|#)\s*/i, "")}` : `Unit ${spare.shift()}`, beds, suggestions, start };
  });
}
