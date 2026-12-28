/** A Google Maps search for a business or an address. It opens the place with its photos, reviews and contact details. */
export const mapsSearch = (...words: Array<string | null | undefined>) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([...words.filter(Boolean).map((w) => w!.replace(/,?\s*Chicago,?\s*IL(\s+\d{5}(-\d{4})?)?\s*$/i, "")), "Chicago, IL"].join(", "))}`;

/** Our sources give an address, not the ad itself, so this searches for the ad or for what the listing sites kept of it. */
export const listingSearch = (address: string, what: "for rent" | "sold") =>
  `https://www.google.com/search?q=${encodeURIComponent(`"${address.replace(/,?\s*Chicago,?\s*IL.*$/i, "")}" Chicago ${what}`)}`;
