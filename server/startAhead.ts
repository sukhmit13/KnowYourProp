import { fetchBuildingRecords } from "./permits";
import { fetchEnvironmentHistory } from "./environmentHistory";
import { getLicenseHistory } from "./licenseHistory";
import { findPin, getAssociatedAddresses } from "./pinResolver";
import { getAhead, recent } from "./sharedCache";
import { getLotArea } from "./lotArea";
import { getFiledPlans } from "./filedPlans";
import { getLotLayout } from "./lotLayout";
import { getShortTermRulesAhead } from "./shortTermRentalRules";
import { getAirbnbAhead } from "./airbnbStats";
import { localApi } from "./reportInputs";

/** Looked up once and used by every search that needs it. */
const parcelAddresses = (address: string, pins: string[]) => pins.length
  ? recent(["parcel-addresses", address, pins.map((pin) => pin.replace(/\D/g, ""))], () => getAssociatedAddresses(address, pins)) : undefined;

/** Permits, violations and hearings for the address and for every other address of its parcels. */
export function getBuildingRecords(address: string, pins: string[]) {
  return fetchBuildingRecords(address, pins, parcelAddresses(address, pins));
}

/** The City's environmental records for every address of the parcel, and what is right next door. */
export async function getEnvironmentHistory(address: string, pins: string[], lat: number, lon: number) {
  return fetchEnvironmentHistory(lat, lon, Array.from(new Set([address, ...await parcelAddresses(address, pins) ?? []])), pins);
}

/** Every business licensed at the address or at another address of its parcels. */
export const getPropertyLicenseHistory = (address: string, pins: string[]) => getLicenseHistory(address, parcelAddresses(address, pins));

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
    if (pin) await Promise.all([getBuildingRecords(address, [pin]), getLotArea(pin), getLotLayout(address, pin), getFiledPlans(address)]);
  });
}

/**
 * Called when a report is created or opened. The server asks itself the page's first two questions, the location
 * and then the parcel, in the page's own words, so the page joins the answers already on their way.
 */
export function openReportAhead(run: { id: number; address: string; confirmedPin?: string | null }): void {
  getAhead(getAirbnbAhead);
  getAhead(() => recent(["open-report", run.id, run.address, run.confirmedPin ?? null], async () => {
    const at = await localApi("/api/geocoding/lookup", { address: run.address });
    if (at?.lat == null || at?.lon == null) throw new Error("location not found ahead of the page");
    await localApi("/api/pins/resolve", { address: run.address, lat: at.lat, lon: at.lon, pin: run.confirmedPin ?? undefined });
  }));
}
