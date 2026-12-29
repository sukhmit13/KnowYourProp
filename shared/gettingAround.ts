import { listingParkingText, type ListingParking } from "./listingParking";
/** Getting around from an address: rides without a transfer, Divvy, the street itself and permit parking. server/gettingAround.ts reads the sources. */
export interface RideTo { place: string; at: string; midday: number; rush: number | null }
export interface RouteRides {
  agency: "CTA" | "Metra"; kind: "rail" | "bus"; route: string; stop: string; miles: number;
  /** Minutes between departures on a weekday, for the busier direction. Null when there are too few to call it a frequency. */
  everyMidday: number | null; everyRush: number | null; weekdayTrips: number; to: RideTo[];
}
export interface Rides { serviceDay: string; collected: string; routes: RouteRides[] }
export interface DivvyStation { name: string; docks: number; miles: number; lat: number; lon: number }
export interface Divvy { quarter: number; quarterDocks: number; half: number; nearest: DivvyStation[] }
export interface StreetFacts {
  street: string; blockFt: number; between: [string | null, string | null];
  /** "both" also covers a boulevard with a one-way road on each side. */
  travel: "north" | "south" | "east" | "west" | "one-way" | "both"; divided: boolean;
  /** How far the street runs before it stops, on the City's map, and what is at each end. Null where side-by-side roadways make the length unsure. */
  runFt: number | null; ends: [string | null, string | null];
}
export interface PermitParking {
  /** Signed zones on this side of the block, then on the other side. */
  here: string[]; across: string[];
  /** Zones this address can buy permits for although no signs are posted at its door. */
  eligible: string[];
}
/** A part is null when its source did not answer. `street` is also null when the address is not on the City's street map. */
export interface GettingAround { rides: Rides | null; divvy: Divvy | null; street: StreetFacts | null; parking: PermitParking | null; missed: string[] }

export const walkMinutes = (miles: number) => Math.max(1, Math.round(miles * 20));
export const lengthText = (feet: number) => feet < 2_640 ? `${Math.round(feet).toLocaleString("en-US")} feet` : `${(feet / 5280).toFixed(1)} miles`;
const list = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
const zones = (ids: string[]) => `${ids.length > 1 ? "zones" : "zone"} ${list(ids)}`;

export function travelText(s: StreetFacts): string {
  if (s.travel === "both") return s.divided ? "Divided, with one-way traffic on each side" : "Two-way";
  return s.travel === "one-way" ? "One-way" : `One-way ${s.travel}bound`;
}
export const blockText = (s: StreetFacts) => `${travelText(s)} on this block${s.between.every(Boolean) ? `, between ${s.between.join(" and ")}` : ""}.`;
/** Where the street stops. Never says a street is quiet: a one-way street can still be a busy cut-through. */
export function runText(s: StreetFacts): string | null {
  if (s.runFt == null) return null;
  const [a, b] = s.ends;
  const where = a && b ? `, from ${a} to ${b}` : a || b ? `, with one end at ${a ?? b}` : "";
  if (Math.abs(s.runFt - s.blockFt) < 30) return `${s.street} is only this one block here, ${lengthText(s.runFt)}${where}. It doesn't continue past either end.`;
  return `${s.street} runs ${lengthText(s.runFt)} without a break${where}.`;
}
export function parkingText(p: PermitParking): string {
  if (p.here.length) return `Permit parking, ${zones(p.here)}. Guests need a daily permit during the posted hours.`;
  const extra = p.eligible.length ? ` People at this address can buy permits for ${zones(p.eligible)} nearby.` : "";
  if (p.across.length) return `No permit zone is listed on this side of the block. The other side is in ${zones(p.across)}.${extra}`;
  return `No permit zone is listed on this block, so guests shouldn't need a permit.${extra}`;
}
export const PARKING_GAP = "The City's list doesn't give the hours, and it has no list of meters, so check the signs.";

const every = (m: number | null) => m == null ? null : `about every ${m} minutes midday`;
export const often = (r: RouteRides) => every(r.everyMidday) ?? `${r.weekdayTrips} ${r.kind === "rail" ? "trains" : "buses"} a weekday`;
/** The quickest way to a place, walk included. */
export function quickest(rides: Rides | null | undefined, place: string): { route: RouteRides; ride: RideTo; total: number } | null {
  const ways = (rides?.routes ?? []).flatMap((route) => route.to.filter((t) => t.place === place).map((ride) => ({ route, ride, total: walkMinutes(route.miles) + ride.midday })));
  return ways.sort((a, b) => a.total - b.total)[0] ?? null;
}

/** "2-car garage", or that the County lists none. Null when the County's record says nothing either way. */
export function garageOnRecord(card: { garageSize?: string | null; garageAttached?: boolean; noGarage?: boolean } | null | undefined): string | null {
  if (card?.garageSize) return `${card.garageSize.replace(/ cars?$/i, "")}-car${card.garageAttached ? ", attached" : ""}`;
  return card?.noGarage ? "None listed" : null;
}

/** Plain lines for the Insight Report and the chat. */
export function gettingAroundLines(g: GettingAround, garage?: string | null, listing?: ListingParking | null): string[] {
  const lines = ["\nGETTING AROUND (City and CTA records):"];
  if (g.street) lines.push(`  Street: ${blockText(g.street)} ${runText(g.street) ?? ""} Do not call the street quiet or low-traffic on this alone.`);
  if (listing) lines.push(`  Parking in the ${listing.onMarket ? "current" : "last"} listing (the seller's or landlord's claim, not checked): ${listingParkingText(listing)}.${listing.facts.length ? "" : " Do not say there is no parking."}`);
  if (garage) lines.push(`  Garage on the County record: ${garage}. This does not say whether a tenant may use it.`);
  if (g.parking) lines.push(`  Street parking: ${parkingText(g.parking)} ${PARKING_GAP}`);
  if (g.divvy) lines.push(g.divvy.nearest.length ? `  Divvy stations: ${g.divvy.quarter} within 1/4 mile (${g.divvy.quarterDocks} docks), ${g.divvy.half} within 1/2 mile. Closest: ${g.divvy.nearest[0].name}, ${g.divvy.nearest[0].miles.toFixed(2)} mi` : "  Divvy: no station within 1/2 mile");
  for (const r of g.rides?.routes ?? []) lines.push(`  ${r.route} from ${r.stop} (${r.miles.toFixed(2)} mi), ${often(r)}: ${r.to.slice(0, 14).map((t) => `${t.place} ${t.midday} min`).join(", ")}`);
  if (g.rides) lines.push(`  Ride times are scheduled weekday minutes on board, without a transfer. Walking and waiting are extra.`);
  if (g.missed.length) lines.push(`  Could not be checked: ${g.missed.join(", ")}. Do not state or imply anything about them.`);
  return lines;
}
