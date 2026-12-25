import { fetchBuildingRecords } from "./permits";
import { findPin, getAssociatedAddresses } from "./pinResolver";
import { getAhead, recent } from "./sharedCache";
import { getLotArea } from "./lotArea";
import { getShortTermRulesAhead } from "./shortTermRentalRules";
import { getAirbnbAhead } from "./airbnbStats";

/** Permits, violations and hearings for the address and for every other address of its parcels. */
export function getBuildingRecords(address: string, pins: string[]) {
  return fetchBuildingRecords(address, pins, pins.length
    ? recent(["parcel-addresses", address, pins.map((pin) => pin.replace(/\D/g, ""))], () => getAssociatedAddresses(address, pins)) : undefined);
}

/**
 * The parcel number is known here well before the whole county record is ready for the page. The page's next
 * questions start now, and it picks up these same answers when it asks.
 */
export function startAhead(address: string, lat: unknown, lon: unknown, confirmedPin: unknown): void {
  const at = typeof lat === "number" && typeof lon === "number" ? { lat, lon } : null;
  if (at) getAhead(() => getShortTermRulesAhead(at.lat, at.lon));
  getAhead(async () => {
    const confirmed = /^\d{14}$/.test(String(confirmedPin ?? "")) ? String(confirmedPin) : null;
    const pin = confirmed ?? (await findPin(address, at?.lat, at?.lon)).pin;
    if (pin) await Promise.all([getBuildingRecords(address, [pin]), getLotArea(pin)]);
  });
}

/** Called as a report opens. */
export const openReportAhead = () => getAhead(getAirbnbAhead);
