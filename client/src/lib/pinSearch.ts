import { addressUnit, buildingAddressKey } from "@shared/addressUnit";
import { asPin } from "@shared/parcelSuggestion";

/** A PIN someone searched with travels to their new report, so an address with several parcels opens the right one. */
const STORE = "kyp_searched_pin";
const keyOf = (address: string) => `${buildingAddressKey(address)}#${addressUnit(address) ?? ""}`;

export function rememberPin(address: string, pin: string) {
  try { sessionStorage.setItem(STORE, JSON.stringify({ key: keyOf(address), pin })); } catch { /* private browsing */ }
}

export function forgetPin() {
  try { sessionStorage.removeItem(STORE); } catch { /* private browsing */ }
}

export function searchedPin(address: string): string | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE) ?? "null");
    return saved?.key === keyOf(address) && asPin(saved.pin) ? saved.pin : null;
  } catch { return null; }
}

/** The address a typed PIN belongs to. Null when this is not a PIN. Throws a message the user can act on. */
export async function addressForPin(typed: string): Promise<string | null> {
  const pin = asPin(typed);
  if (!pin) return null;
  const response = await fetch(`/api/pins/identify?pin=${pin}`, { credentials: "include" });
  const found = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(found.message || "This PIN could not be checked. Please try again.");
  rememberPin(found.address, pin);
  return found.address;
}
