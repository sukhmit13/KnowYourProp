import { listingParkingText, type ListingParking } from "./listingParking";

/**
 * Whether a driveway runs in from the street. No City or County dataset lists them, so it takes two sources: the listing's own
 * words, and two separate AI readings of the County's newest aerial photo. Only what both readings say alike is used, except
 * that one "yes" beside one "unclear" backs up a listing that says so.
 */
export type Seen = "yes" | "no" | "unclear";
export type DrivewayPhoto =
  /** The building leaves no space beside or in front of it for a car, so the photo was not read. */
  | { status: "no-room" }
  | { status: "unmeasured" | "unavailable" }
  | { status: "read"; year: number; driveway: Seen; /** One reading says yes and the other could not tell. Counts only when a listing says so too. */ maybe?: boolean; /** A garage or carport standing on the lot. */ garage: Seen };

const DRIVEWAY = /\bdriveways?\b|\b(?:side|private|circular|front|paved|concrete)[- ]drives?\b/i;
const NO_DRIVEWAY = /\b(?:no|without(?: a)?) (?:\w+ )?driveway\b/i;
/** Off the alley is the usual way in, so a listing that says so is not claiming a street driveway. */
const FROM_ALLEY = /\balley\b/i;
/** True when the listing claims one, false when it says there is none, null when it says nothing either way. */
export function listingDriveway(said: ListingParking | null | undefined): boolean | null {
  const facts = said?.facts ?? [];
  if (facts.some((f) => NO_DRIVEWAY.test(f))) return false;
  return facts.some((f) => DRIVEWAY.test(f) && !FROM_ALLEY.test(f)) ? true : null;
}

export interface DrivewayAnswer { found: "confirmed" | "photo" | "listing" | "no" | "unknown"; answer: string; note: string }
export function drivewayAnswer(photo: DrivewayPhoto | null | undefined, said: ListingParking | null | undefined): DrivewayAnswer {
  const claimed = listingDriveway(said), seen = photo?.status === "read" ? photo.driveway : photo?.status === "no-room" ? "no" : "unclear";
  const picture = photo?.status === "read" ? `the County's ${photo.year} aerial photo` : "the County's maps";
  const perk = "Most Chicago lots take cars in from the alley.";
  if (seen === "yes" && claimed) return { found: "confirmed", answer: "Yes", note: `The listing says so and ${picture} shows one. ${perk}` };
  if (claimed && photo?.status === "read" && photo.maybe) return { found: "confirmed", answer: "Yes", note: `The listing says so and ${picture} appears to show one, partly hidden by trees or shadow. ${perk}` };
  if (seen === "yes") return { found: "photo", answer: "Looks like it", note: `${picture[0].toUpperCase() + picture.slice(1)} shows one, but ${claimed === false ? "the listing says there is none" : said ? "the listing doesn't mention it" : "there is no listing to check it against"}. Confirm it's on this lot and not shared. ${perk}` };
  if (claimed) return { found: "listing", answer: "The listing says yes", note: `${picture[0].toUpperCase() + picture.slice(1)} ${seen === "no" ? "doesn't show one" : "couldn't confirm it"}. Look for it in person.` };
  if (seen === "no") return { found: "no", answer: "None seen", note: photo?.status === "no-room" ? "The maps show no space beside or in front of the building wide enough for a car." : `Not visible in ${picture}.` };
  return { found: "unknown", answer: "Not clear", note: photo?.status === "read" ? `Trees, shadows or roofs hide part of the lot in ${picture}.` : "The aerial photo could not be read." };
}
export const drivewayLines = (photo: DrivewayPhoto | null | undefined, said: ListingParking | null | undefined): string[] => {
  const a = drivewayAnswer(photo, said);
  return [`\nDRIVEWAY FROM THE STREET (the listing matched with two AI readings of the County aerial photo): ${a.answer}. ${a.note}${said?.facts.length ? ` Listing on parking: ${listingParkingText(said)}.` : ""}${
    a.found === "confirmed" ? " A street driveway is uncommon in Chicago and worth saying." : a.found === "photo" || a.found === "listing" ? " Only one source shows it, so say which one and tell the reader to double-check." : a.found === "unknown" ? " Do not state or imply whether there is one." : ""}`];
};
