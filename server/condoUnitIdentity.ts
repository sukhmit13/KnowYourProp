import { addressUnit, buildingAddressKey, propertyStreetAddress, withoutAddressUnit } from "../shared/addressUnit";

export interface UnitCandidate { unit: string; pin: string; address: string }
export interface UnitIdentity {
  applies: boolean;
  pin?: string;
  matchedUnit?: string;
  unitCandidates?: UnitCandidate[];
  error?: string;
}
type Row = { pin: string; prop_address_full: string; year: string };

/** County property situs addresses only; never use tax mailing addresses as unit evidence. */
export function countyUnitCandidates(rows: Row[], building: string): UnitCandidate[] {
  const latest = new Map<string, Row>();
  for (const row of rows) {
    if (!/^\d{14}$/.test(row.pin)) continue;
    const prior = latest.get(row.pin);
    if (!prior || Number(row.year) > Number(prior.year)) latest.set(row.pin, row);
  }
  return Array.from(latest.values()).flatMap(row => {
    const raw = row.prop_address_full.toUpperCase().trim();
    const explicit = addressUnit(raw);
    // County parcel-address rows often omit the literal "UNIT".
    const suffix = raw.match(/\s(?:ST|STREET|AVE|AVENUE|BLVD|BOULEVARD|RD|ROAD|DR|DRIVE|CT|COURT|PL|PLACE|LN|LANE|TER|TERRACE|PKWY|PARKWAY)\.?\s+([A-Z0-9-]+)$/);
    const unit = explicit || suffix?.[1];
    const base = explicit ? withoutAddressUnit(raw) : suffix ? raw.slice(0, raw.lastIndexOf(unit!)).trim() : raw;
    return unit && buildingAddressKey(base) === buildingAddressKey(building)
      ? [{ unit, pin: row.pin, address: raw }] : [];
  }).sort((a, b) => a.unit.localeCompare(b.unit, undefined, { numeric: true }));
}

export function selectCondoUnit(candidates: UnitCandidate[], unit: string | null): UnitIdentity {
  const exact = unit ? candidates.filter(row => row.unit === unit) : [];
  if (exact.length === 1) return { applies: true, pin: exact[0].pin, matchedUnit: exact[0].unit, unitCandidates: candidates };
  return {
    applies: true, unitCandidates: candidates,
    error: unit
      ? `Unit ${unit} could not be uniquely verified in the county's condo property addresses. No parcel was selected. Confirm the unit's PIN; mailing addresses are not proof of the property unit.`
      : "This address has separately assessed condo units. Select a county-listed unit before loading parcel records.",
  };
}

const cache = new Map<string, { expires: number; value: UnitIdentity }>();
const pending = new Map<string, Promise<UnitIdentity>>();

export async function resolveCondoUnitIdentity(address: string): Promise<UnitIdentity> {
  const unit = addressUnit(address);
  const base = propertyStreetAddress(address).toUpperCase().replace(/\./g, "").trim();
  const key = `${buildingAddressKey(base)}:${unit || ""}`;
  const saved = cache.get(key);
  if (saved && saved.expires > Date.now()) return saved.value;
  if (pending.has(key)) return pending.get(key)!;
  const work = (async (): Promise<UnitIdentity> => {
    try {
      const street = base.match(/^(\d+)\s+(?:(N|S|E|W)\s+)?(.+?)(?:\s+(?:ST|STREET|AVE|AVENUE|BLVD|BOULEVARD|RD|ROAD|DR|DRIVE|CT|COURT|PL|PLACE|LN|LANE|TER|TERRACE|PKWY|PARKWAY))?$/);
      if (!street) return unit ? { applies: true, error: "The unit address could not be verified. No parcel was selected." } : { applies: false };
      const prefix = `${street[1]} ${street[2] ? street[2] + " " : ""}${street[3]}`.replace(/'/g, "''");
      const params = new URLSearchParams({
        "$select": "pin,prop_address_full,max(year) as year",
        "$where": `upper(prop_address_full) like '${prefix}%' AND prop_address_city_name='CHICAGO'`,
        "$group": "pin,prop_address_full", "$limit": "1000",
      });
      const response = await fetch(`https://datacatalog.cookcountyil.gov/resource/3723-97qp.json?${params}`, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error(`County parcel addresses HTTP ${response.status}`);
      const rows = await response.json() as Row[];
      if (!Array.isArray(rows) || rows.length >= 1000) throw new Error("County parcel address coverage incomplete");
      const candidates = countyUnitCandidates(rows, base);
      if (!candidates.length) {
        // A typed apartment does not create a separate parcel in an ordinary multifamily building.
        // Verify the single building record before allowing its existing building-level lookup.
        const buildingRows = rows.filter(row => buildingAddressKey(row.prop_address_full) === buildingAddressKey(base));
        const pins = Array.from(new Set(buildingRows.map(row => row.pin)));
        if (unit && pins.length !== 1) return { applies: true, error: `Unit ${unit} could not be verified in county property addresses. No parcel was selected.` };
        if (unit && pins.length === 1) {
          const params = new URLSearchParams({ "$select": "class", "$where": `pin='${pins[0]}'`, "$order": "year DESC", "$limit": "1" });
          const classification = await fetch(`https://datacatalog.cookcountyil.gov/resource/x54s-btds.json?${params}`, { signal: AbortSignal.timeout(12000) });
          if (!classification.ok) throw new Error("Building classification unavailable");
          const classes = await classification.json() as { class: string }[];
          // Only a positively identified non-condo building can ignore an apartment
          // for parcel selection. A missing unit on a condo PIN is not a match.
          const propertyClass = String(classes[0]?.class || "").replace(/\D/g, "");
          if (!propertyClass || propertyClass === "299") return {
            applies: true, error: `A separate property parcel for Unit ${unit} could not be verified. No parcel was selected.`,
          };
        }
        return { applies: false };
      }
      // Only show unit choices where the county condo characteristics confirm condo PINs.
      const pinSet = Array.from(new Set(candidates.map(row => row.pin)));
      const condoParams = new URLSearchParams({ "$select": "distinct pin", "$where": `pin in (${pinSet.map(pin => `'${pin}'`).join(",")}) AND class='299'`, "$limit": "1000" });
      const condoResponse = await fetch(`https://datacatalog.cookcountyil.gov/resource/3r7i-mrz4.json?${condoParams}`, { signal: AbortSignal.timeout(12000) });
      if (!condoResponse.ok) throw new Error(`County condo classification HTTP ${condoResponse.status}`);
      const condoRows = await condoResponse.json() as { pin: string }[];
      const condoPins = new Set(condoRows.map(row => row.pin));
      const condos = candidates.filter(row => condoPins.has(row.pin));
      if (!condos.length) return unit
        ? { applies: true, error: `A separate condo parcel for Unit ${unit} could not be verified. No parcel was selected.` }
        : { applies: false };
      return selectCondoUnit(condos, unit);
    } catch (error) {
      console.warn("[CONDO UNIT] Address verification unavailable:", error instanceof Error ? error.message : "Unknown error");
      return { applies: true, error: "County unit verification is unavailable. No parcel was selected; retry or confirm the property's PIN manually." };
    }
  })();
  pending.set(key, work);
  try {
    const value = await work;
    // Briefly cache errors, not the same day-long TTL as verified matches.
    cache.set(key, { expires: Date.now() + (value.error ? 60_000 : 24 * 60 * 60 * 1000), value });
    if (cache.size > 1000) cache.delete(cache.keys().next().value!);
    return value;
  } finally { pending.delete(key); }
}
