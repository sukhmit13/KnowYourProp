/**
 * What the City's own lists say about one property. The four are separate things: a survey
 * color is a rating, while a landmark, a landmark district and the National Register are designations.
 * "unknown" means a list could not be checked. Never show it as "no".
 */
export type Listed = "yes" | "no" | "unknown";
export interface SurveyBuilding {
  color: string;
  address: string | null;
  name: string | null;
  /** Year construction started, when the survey gives one. */
  year: number | null;
  decade: number | null;
  demolished: boolean;
}
export interface ChicagoLandmark { name: string; id: string | null; address: string | null; built: string | null; architect: string | null; designated: string | null }
export interface LandmarkDistrict { name: string; id: string | null; designated: string | null }
export interface RegisterListing { name: string; district: boolean; nationalLandmark: boolean }
export interface HistoricLists {
  landmark: { status: Listed; items: ChicagoLandmark[] };
  district: { status: Listed; items: LandmarkDistrict[] };
  register: { status: Listed; items: RegisterListing[] };
  survey: { status: Listed; items: SurveyBuilding[] };
}
export interface HistoricStatus extends HistoricLists {
  /** Other parcels in the same assembled site that are on a list. */
  otherParcels?: ({ address: string } & HistoricLists)[];
}

export const HISTORIC_SOURCES = {
  landmark: { label: "City of Chicago map of designated landmarks and districts", url: "https://gisapps.cityofchicago.org/zoning/" },
  register: { label: "National Register, City of Chicago copy", url: "https://data.cityofchicago.org/d/bqx3-yhry" },
  survey: { label: "Chicago Historic Resources Survey", url: "https://data.cityofchicago.org/d/2u8t-236p" },
  delay: { label: "Demolition delay rule", url: "https://www.chicago.gov/city/en/depts/dcd/supp_info/demolition_delay.html" },
  review: { label: "Landmark permit review", url: "https://www.chicago.gov/city/en/depts/dcd/provdrs/hist/svcs/permit_review.html" },
};

/** Reports saved before this shape existed held a single, often wrong, answer. */
export const isHistoricStatus = (value: any): value is HistoricStatus => !!value?.landmark?.status && !!value?.survey?.status;

export const isDesignated = (h: HistoricLists) => h.landmark.status === "yes" || h.district.status === "yes";
export const standing = (h: HistoricLists) => h.survey.items.filter((b) => !b.demolished);
const ORDER = ["Red", "Orange"];
/** The highest color on the lot. */
export function surveyColor(h: HistoricLists): string | null {
  const colors = standing(h).map((b) => b.color);
  return ORDER.find((c) => colors.includes(c)) ?? colors[0] ?? null;
}
/**
 * The City's hold covers red and orange buildings that are not already landmarks or in a landmark
 * district; those go through landmark permit review instead. Null when a list was not checked.
 */
export function demolitionDelay(h: HistoricLists): boolean | null {
  if (isDesignated(h)) return false;
  if (!ORDER.includes(surveyColor(h) ?? "")) return h.survey.status === "unknown" ? null : false;
  return h.landmark.status === "unknown" || h.district.status === "unknown" ? null : true;
}
export const anyListed = (h: HistoricLists) => [h.landmark, h.district, h.register, h.survey].some((l) => l.status === "yes");
export const anyUnchecked = (h: HistoricLists) => [h.landmark, h.district, h.register, h.survey].some((l) => l.status === "unknown");

const the = (name: string) => (/district|extension|ext\b/i.test(name) ? name : `${name} landmark district`);
/** Short facts for the section header, the printed report and the report writer. */
export function historicFacts(h: HistoricLists): string[] {
  const color = surveyColor(h);
  const registered = h.register.items.find((r) => !r.district) ?? h.register.items[0];
  return [
    h.landmark.items[0] && `Chicago Landmark: ${h.landmark.items[0].name}`,
    h.district.items[0] && `In a Chicago Landmark district: ${h.district.items.map((d) => the(d.name)).join(", ")}`,
    registered && (registered.district ? `In a National Register district: ${registered.name}` : `On the National Register: ${registered.name}`),
    color && `${color}-rated in the City's historic survey`,
    !color && h.survey.items.length > 0 && "In the City's historic survey, building marked demolished",
  ].filter((x): x is string => !!x);
}
export function historicTakeaway(h: HistoricStatus): string {
  const facts = historicFacts(h);
  if (facts.length) return `${facts.join(" · ")}.`;
  if (h.otherParcels?.length) return `${h.otherParcels[0].address}: ${historicFacts(h.otherParcels[0]).join(" · ")}.`;
  return anyUnchecked(h) ? "Some City historic lists could not be checked for this address." : "Not on any of the City's historic lists.";
}
export function historicBadge(h: HistoricLists): string | undefined {
  if (h.landmark.status === "yes") return "CHICAGO LANDMARK";
  if (h.district.status === "yes") return "LANDMARK DISTRICT";
  if (h.register.status === "yes") return h.register.items.some((r) => !r.district) ? "NATIONAL REGISTER" : "NATIONAL REGISTER DISTRICT";
  const color = surveyColor(h);
  return color ? `${color.toUpperCase()} RATING` : undefined;
}
