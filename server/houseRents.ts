import { addressUnit } from "../shared/addressUnit";
import { askedThisYear, crossing, isHouseClass, rentRow, type RentGroup, type RentRow, type TooFew, type TypedRental } from "../shared/rentByType";
import { countyStreet, countyStreetNames } from "./countyStreet";
import { countyRows, quoted } from "./countySales";
import { allowRentalProviderAttempt, withRentalCacheLock } from "./rentalCache";
import { allActiveRentals, getCached, RentcastUnavailable, setCached } from "./rentcast";
import { neighborhoodAt } from "./incentiveFit";
import { distanceMiles } from "./rentalComparables";

/**
 * Asking rents for detached houses. Few are listed at any one time, so the search is wider than for apartments and,
 * where too few are for rent today, counts houses listed in the past year. The property's own neighborhood comes first. RentCast calls some two-flat units
 * houses, so each address must also be a house in the County's records.
 */
interface House { address: string; price: number; bedrooms: number | null; bathrooms?: number | null; squareFeet: number | null; lat: number; lng: number; active: boolean; listedDate?: string | null }
interface Saved { houses: House[]; pastYear: boolean; checked: boolean; fetchedAt: number }
const ENOUGH = 5, WIDE = 3, PAST = 1.5;
/** One search serves every property in a square about 0.7 by 0.5 mile, so it reaches this much farther than any of them needs. */
const SPARE = 0.5;

export function readHouses(rows: any[], active: boolean): House[] {
  return rows.flatMap((r) => {
    const address = String(r.formattedAddress ?? "").trim();
    if (r.propertyType !== "Single Family" || !address || addressUnit(address) || !(r.price >= 400 && r.price <= 15000)
      || !Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) return [];
    return [{ address, price: r.price, bedrooms: typeof r.bedrooms === "number" ? r.bedrooms : null, bathrooms: typeof r.bathrooms === "number" ? r.bathrooms : null, squareFeet: r.squareFootage > 0 ? r.squareFootage : null, lat: r.latitude, lng: r.longitude, active, listedDate: r.listedDate ?? null }];
  });
}

/** Only the addresses the County records as a detached house with one home. Throws when the County does not answer. */
export async function countyHouses(houses: House[], ask: typeof countyRows = countyRows): Promise<House[]> {
  const spelled = new Map<string, House[]>();
  for (const house of houses) {
    const street = countyStreet(house.address);
    if (!street?.direction || !street.suffix) continue;
    for (const name of countyStreetNames(street.name)) {
      const key = `${street.houseNumber} ${street.direction} ${name} ${street.suffix}`;
      for (const k of [key, `${key} HSE`]) spelled.set(k, [...(spelled.get(k) ?? []), house]);
    }
  }
  const batches = <T,>(all: T[], size: number) => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size));
  const since = new Date().getFullYear() - 2;
  const filed = (await Promise.all(batches(Array.from(spelled.keys()), 100).map((keys) => ask<{ pin: string; prop_address_full: string }>("3723-97qp", {
    $select: "pin,prop_address_full", $where: `prop_address_city_name='CHICAGO' AND year>=${since} AND prop_address_full in (${quoted(keys.map((k) => k.replace(/'/g, "''")))})`,
  }, 20_000)))).flat();
  const pins = Array.from(new Set(filed.map((row) => row.pin)));
  const classes = new Map((await Promise.all(batches(pins, 100).map((some) => ask<{ pin: string; class: string }>("pabr-t5kh", { $select: "pin,class", $where: `pin in (${quoted(some)})` }, 1000)))).flat().map((row) => [row.pin, row.class] as const));
  const found = new Map<House, string[]>();
  for (const row of filed) for (const house of spelled.get(row.prop_address_full) ?? []) found.set(house, [...(found.get(house) ?? []), classes.get(row.pin) ?? ""]);
  // A side lot or garage at the same address does not matter; a flat or a condo there does.
  return houses.filter((house) => {
    const here = found.get(house) ?? [];
    return here.some(isHouseClass) && !here.some((code) => /^(21[1-3]|299|[359])/.test(code));
  });
}

/**
 * Rents change from one neighborhood to the next, so houses in the property's own community area come first, even when
 * others are closer. Only where the area has fewer than three does the search take in the neighborhoods around it.
 */
export function houseRows(houses: House[], lat: number, lng: number, pastYear: boolean, areaOf: (lat: number, lng: number) => string | null = neighborhoodAt): { byBedroom: RentRow[]; tooFew: TooFew[] } {
  const own = areaOf(lat, lng);
  const placed = houses.map((h) => ({ ...h, distanceMiles: distanceMiles(lat, lng, h.lat, h.lng), neighborhood: areaOf(h.lat, h.lng) }));
  const within = (miles: number, past: boolean, ownOnly: boolean) => {
    const seen = new Set<string>();
    // One house counts once, at its rent today or else its newest one, even when an older listing spells the lot as "10-12".
    const spot = (h: House) => { const s = countyStreet(h.address); return s ? [s.houseNumber, s.direction, s.name, s.suffix].join(" ") : h.address.toUpperCase(); };
    return placed.filter((h) => h.distanceMiles <= miles && (h.active || past) && askedThisYear(h) && (!ownOnly || h.neighborhood === own)).sort((a, b) => Number(b.active) - Number(a.active) || String(b.listedDate ?? "").localeCompare(String(a.listedDate ?? "")))
      .filter((h) => !seen.has(spot(h)) && !!seen.add(spot(h)));
  };
  const past = (miles: number) => pastYear ? [{ miles, past: true }] : [];
  const best = (bedrooms: number, tries: { miles: number; past: boolean }[], ownOnly: boolean) => {
    let found: RentRow | null = null;
    for (const t of tries) {
      const row = rentRow(within(t.miles, t.past, ownOnly), bedrooms);
      if (row && (!found || row.totalListings > found.totalListings)) found = { ...row, radiusMiles: t.miles, ...(t.past ? { pastYear: true } : {}), ...(ownOnly ? { neighborhood: own } : {}) };
      if (found && found.totalListings >= ENOUGH) break;
    }
    return found;
  };
  // Only what the page shows is sent.
  const shown = (listings: TypedRental[]) => listings.map(({ address, price, bedrooms, bathrooms, squareFeet, distanceMiles, neighborhood, listedDate, active }) =>
    ({ address, price, bedrooms, bathrooms, squareFeet, distanceMiles: Math.round(distanceMiles! * 10) / 10, neighborhood, listedDate, active }));
  const tooFew: TooFew[] = [];
  const byBedroom = [1, 2, 3, 4, 5].flatMap((bedrooms) => {
    const here = own ? best(bedrooms, [{ miles: PAST, past: false }, ...past(PAST), { miles: WIDE, past: false }, ...past(WIDE)], true) : null;
    const row = here ? here : best(bedrooms, [{ miles: 0.75, past: false }, { miles: PAST, past: false }, ...past(PAST), { miles: WIDE, past: false }, ...past(WIDE)], false);
    if (row) return [{ ...crossing(row, row === here ? null : own), listings: shown(row.listings!) }];
    const some = within(WIDE, pastYear, false).filter((h) => h.bedrooms === bedrooms).sort((a, b) => a.distanceMiles - b.distanceMiles);
    if (some.length) tooFew.push({ bedrooms, listings: shown(some) });
    return [];
  });
  return { byBedroom, tooFew };
}

export const housesKey = (lat: number, lng: number) => `houses:v2:${lat.toFixed(2)},${lng.toFixed(2)}`;

export async function getHouseRents(lat: number, lng: number, rentals = allActiveRentals, check = countyHouses): Promise<RentGroup> {
  const key = housesKey(lat, lng), center = [Number(lat.toFixed(2)), Number(lng.toFixed(2))] as const;
  // v2: listings carry baths.
  // Read inside the lock and thrown after it, so what was paid for and the pause between tries are both kept.
  const saved = await withRentalCacheLock(key, async (client): Promise<(Saved & { isStale?: boolean }) | null> => {
    let data = await getCached<Saved>("houses", key, client);
    if (!data) {
      const stale = await getCached<Saved>("houses", key, client, true);
      const fallback = stale?.checked ? { ...stale, isStale: true } : null;
      if (!process.env.RENTCAST_API_KEY || !(await allowRentalProviderAttempt(client, key))) return fallback;
      try {
        const now = readHouses(await rentals(center[0], center[1], WIDE + SPARE, undefined, "&propertyType=Single%20Family"), true);
        const past = await rentals(center[0], center[1], PAST + SPARE, undefined, "&propertyType=Single%20Family&daysOld=*:365", "Inactive").then((rows) => readHouses(rows, false))
          .catch((e: any) => { console.warn("[HOUSE RENTS] Past year not read:", e.message); return null; });
        data = { houses: [...now, ...(past ?? [])], pastYear: !!past, checked: false, fetchedAt: Date.now() };
      } catch (e: any) {
        console.error("[HOUSE RENTS] RentCast:", e.message);
        return fallback;
      }
    }
    if (!data.checked) {
      try { data = { ...data, houses: await check(data.houses), checked: true }; }
      catch (e: any) { console.error("[HOUSE RENTS] County check:", e.message); }
      await setCached("houses", key, data, client);
    }
    return data;
  });
  if (!saved?.checked) throw new RentcastUnavailable("House rents could not be checked");
  return { kind: "houses", ...houseRows(saved.houses, lat, lng, saved.pastYear), fetchedAt: saved.fetchedAt,
    ...(saved.isStale ? { isStale: true, refreshError: "House rents could not be refreshed; showing the last figures retrieved." } : {}) };
}
