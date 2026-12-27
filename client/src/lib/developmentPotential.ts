import { classCode, isVacantClass } from "@shared/assessorClasses";
import { TWO_FLAT_LOT_AREA } from "@shared/lotRules";

/** One parcel's recorded sizes. Zero and blank both mean "not on record". */
export interface ParcelSizes { landSf?: unknown; buildingSf?: unknown; propertyClass?: unknown; mappedLotSf?: number | null }
export type LotSource = "entered" | "county" | "map" | "mixed";

const size = (value: unknown): number | null => {
  const n = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export interface DevelopmentPotential {
  lotSf: number | null;
  lotSource: LotSource | null;
  /** The second parcel's lot size is not known, so only the first is counted. */
  companionLotMissing: boolean;
  /** null when the size is not on record. Never read as an empty lot. */
  buildingSf: number | null;
  vacant: boolean;
  maxFar: number | null;
  maxSf: number | null;
  currentFar: number | null;
  /** Negative when the building is larger than the zoning maximum. */
  unusedSf: number | null;
  lotAreaPerHome: number | null;
  homesAllowed: number | null;
  /** The lot fits a two-flat only under the 1,500 sq ft rule of section 17-2-0303-B. */
  byTwoFlatRule: boolean;
}

export function developmentPotential({ entered, subject, companion, maxFar, lotAreaPerHome, twoFlat }: {
  entered?: { landSf?: unknown; buildingSf?: unknown };
  subject: ParcelSizes; companion?: ParcelSizes | null;
  maxFar?: unknown; lotAreaPerHome?: unknown; twoFlat?: boolean;
}): DevelopmentPotential {
  const lotOf = (p: ParcelSizes) => ({ sf: size(p.landSf) ?? size(p.mappedLotSf), source: size(p.landSf) ? "county" as const : "map" as const });
  const enteredLot = size(entered?.landSf);
  const main = lotOf(subject), second = companion ? lotOf(companion) : null;
  const lotSf = enteredLot ?? (main.sf == null ? null : main.sf + (second?.sf ?? 0));
  const lotSource = lotSf == null ? null : enteredLot ? "entered" : second?.sf && second.source !== main.source ? "mixed" : main.source;

  const vacantLot = (p: ParcelSizes) => !size(p.buildingSf) && isVacantClass(p.propertyClass) && classCode(p.propertyClass) !== "190";
  const builtOn = (p: ParcelSizes) => size(p.buildingSf) ?? (vacantLot(p) ? 0 : null);
  const enteredBuilding = size(entered?.buildingSf);
  const built = [subject, ...(companion ? [companion] : [])].map(builtOn);
  const recorded = built.some((b) => b == null) ? null : built.reduce<number>((sum, b) => sum + b!, 0);
  const buildingSf = enteredBuilding ?? recorded;

  const far = size(maxFar), perHome = size(lotAreaPerHome);
  const maxSf = lotSf && far ? Math.floor(lotSf * far) : null;
  const usual = lotSf && perHome ? Math.floor(lotSf / perHome) : null;
  const byTwoFlatRule = !!twoFlat && usual != null && usual < 2 && lotSf! >= 2 * TWO_FLAT_LOT_AREA;
  return {
    lotSf, lotSource, companionLotMissing: !enteredLot && !!companion && second?.sf == null,
    buildingSf, vacant: buildingSf === 0,
    maxFar: far, maxSf,
    currentFar: lotSf && buildingSf != null ? buildingSf / lotSf : null,
    unusedSf: maxSf != null && buildingSf != null ? maxSf - buildingSf : null,
    lotAreaPerHome: byTwoFlatRule ? TWO_FLAT_LOT_AREA : perHome, homesAllowed: byTwoFlatRule ? 2 : usual, byTwoFlatRule,
  };
}
