import type { CrimeGroup } from "../shared/crime";

/**
 * Crimes reported to Chicago police.
 *
 * Violent and property follow the FBI code the City puts on every report, never the City's own type name:
 * "Battery" and "Assault" cover both the aggravated kind (violent) and the simple kind (neither).
 */
export const VIOLENT: Record<string, string> = {
  "01A": "Homicide", "02": "Criminal sexual assault", "03": "Robbery", "04A": "Aggravated assault", "04B": "Aggravated battery",
};
const PROPERTY = new Set(["05", "06", "07", "09"]);
export const crimeGroup = (code: string): CrimeGroup => VIOLENT[code] ? "violent" : PROPERTY.has(code) ? "property" : "other";
