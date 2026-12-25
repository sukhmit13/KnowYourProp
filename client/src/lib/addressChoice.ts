import { preserveAddressUnit, propertyStreetAddress } from "@shared/addressUnit";
import { addressForPin } from "@/lib/pinSearch";
import { api } from "@shared/routes";

export const CHOOSE_ADDRESS = "More than one Chicago address matches. Pick yours from the list.";

const hasDirection = (address: string) =>
  /^\d+\s+(N|S|E|W|NORTH|SOUTH|EAST|WEST)\.?\s+(?!(AVE?|AVENUE|ST|STREET)\.?$)/i.test(propertyStreetAddress(address));

/**
 * Picking from the dropdown always carries N, S, E or W. This covers an address typed
 * without one: the full address when there is only one, or null when the user must pick.
 * A PIN becomes the address it belongs to; one that cannot be used throws the reason.
 */
export async function completeTypedAddress(typed: string): Promise<string | null> {
  const fromPin = await addressForPin(typed);
  if (fromPin) return fromPin;
  if (!/^\d/.test(typed) || hasDirection(typed)) return typed;
  try {
    const response = await fetch(`${api.geocoding.autocomplete.path}?q=${encodeURIComponent(typed)}&exact=1`, { credentials: "include" });
    if (!response.ok) return typed;
    const options = (await response.json()) as { address: string }[];
    if (options.length > 1) return null;
    return options.length === 1 ? preserveAddressUnit(options[0].address, typed) : typed;
  } catch {
    return typed; // the lookup itself still refuses to guess
  }
}
