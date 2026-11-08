import { addressUnit } from "../../shared/addressUnit";

/**
 * Canonical address normalization utilities.
 *
 * One place for Census geocoder artifact stripping — import from here, nowhere else.
 */

/**
 * Returns true when the user explicitly typed a unit number in their address,
 * e.g. "Unit 2", "Apt 12C", "#304".
 *
 * Critically, the keyword match uses \b on BOTH sides so "United States" is
 * never mistaken for a unit designation (the historical root-cause bug).
 *
 * Letter-only and hyphenated condo labels are also valid user-specified units.
 */
export function hasUserSpecifiedUnit(address: string): boolean {
  return addressUnit(address) !== null;
}

/**
 * Strips letter-only UNIT codes injected by the Census TIGER geocoder
 * (e.g. "UNIT ED", "UNIT FL") from a matched address string.
 *
 * Use only on raw geocoder output when no unit was supplied by the user,
 * never on user input or county property addresses: PH and other letters
 * can also be legitimate unit identifiers.
 *
 * The negative lookahead (?![A-Z0-9]) ensures we only remove codes that are
 * entirely letters — two or more uppercase letters with no trailing digit.
 */
export function stripCensusUnitArtifact(address: string): string {
  return address
    .replace(/,?\s+UNIT\s+[A-Z]{2,4}(?![A-Z0-9])/i, '')
    .trim();
}
