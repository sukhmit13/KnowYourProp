import { addressUnit, withAddressUnit, withoutAddressUnit } from "../shared/addressUnit";
import { formatPin } from "../shared/parcelSuggestion";
import { identifyPin } from "./addressMatcher";
import { exactCityAddresses } from "./cityAddress";

/** The Chicago address a PIN is filed under, or a plain reason why it can't be used. */
export async function chicagoPin(pin: string): Promise<{ pin: string; address: string } | { status: number; message: string }> {
  const found = await identifyPin(pin).catch(() => undefined);
  if (found === undefined) return { status: 503, message: "The county did not answer, so this PIN could not be checked. Please try again." };
  if (!found) return { status: 422, message: `PIN ${formatPin(pin)} is not on the county’s current parcel list. Check the digits, or look for a newer PIN if the lot was split or combined.` };
  if (found.city && found.city.toUpperCase() !== "CHICAGO") return { status: 422, message: `PIN ${formatPin(pin)} is in ${found.city.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase())}, outside Chicago.` };
  if (!found.address) return { status: 422, message: `The county has no street address on file for PIN ${formatPin(pin)}. Search by address, then enter the PIN in the report.` };
  // "HSE" marks the lot with the house on it; it is not part of the address.
  const filed = `${found.address.replace(/ HSE$/i, "")}, Chicago, IL`;
  const unit = addressUnit(filed);
  const street = withoutAddressUnit(filed);
  const [official, ...others] = await exactCityAddresses(street).catch(() => []);
  const address = official && !others.length ? official : street;
  return { pin, address: unit ? withAddressUnit(address, unit) : address };
}
