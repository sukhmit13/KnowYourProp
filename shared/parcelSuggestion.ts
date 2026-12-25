/** A parcel that is probably the one asked for. Nothing may be read from it until the user confirms it. */
export interface ParcelSuggestion {
  /** Null for a condo building: every unit there has its own PIN. */
  pin: string | null;
  /** The address the county files it under. */
  address: string | null;
  condo: boolean;
  /** permit: City building permits at this address name this PIN. building: the City's building map gives this address to a building on the lot. nearest: the closest lots to the City's position. */
  basis: "permit" | "building" | "nearest";
  /** How many permits at this address name it. */
  permits?: number;
  /** From the City's position for the address to the lot. */
  feet: number;
}

export interface NoParcel { suggestions: ParcelSuggestion[]; /** Only what the records show. */ why: string[] }

/** A PIN as people write it: 14 digits, with or without dashes, dots or spaces. */
export function asPin(text: string): string | null {
  if (!/^\s*(?:PIN\s*#?\s*:?\s*)?\d[\d\s.–-]*$/i.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  return digits.length === 14 ? digits : null;
}
export const formatPin = (pin: string) => pin.replace(/^(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})$/, "$1-$2-$3-$4-$5");
