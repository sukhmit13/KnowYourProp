import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as turf from "@turf/turf";
import { COMMUNITY_AREA_NAMES } from "../shared/communityAreaNames";
import { onListChange } from "./keptLists";
import { features, fetchJson, pointQuery, type Fetcher } from "./officialAreas";
import { INCENTIVE_RULES, propertyKind, type HistoricRecord, type IncentiveContext } from "../shared/incentiveRules";
import { ihdaCard, ihdaFor, type IhdaHere } from "./ihda";
import type { ApplicationAvailability } from "../shared/incentiveLifecycle";

/**
 * Place checks for programs that need more than the right use and buyer. The rulebook has already
 * ruled out wrong uses, so a map is only asked when its answer can still matter. A map that does
 * not reply is "unknown" and is never shown as a no.
 */
export interface FitInput extends IncentiveContext, HistoricRecord {
  lat: number; lon: number; address?: string | null; tractGeoid?: string | null;
}
type YesNo = "yes" | "no" | "unknown";
export interface CityLot { pin: string; address: string; status: string; sold?: string; use?: string; opens?: string; deadline?: string; url?: string }
export interface FitFacts {
  foodDesert(): Promise<YesNo>;
  /** Percent of residents below the poverty line in the tract, or null when it could not be read. */
  poverty(): Promise<number | null>;
  /** The City's record of owning or selling this lot; null when there is none, undefined when unchecked. */
  cityLot(): Promise<CityLot | null | undefined>;
  /** The assisted building HUD lists at this address; null when none, undefined when unchecked. */
  section8(): Promise<{ name: string; units: number } | null | undefined>;
  communityArea(): Promise<{ number: number; name: string } | null>;
  /** The City industrial corridor here; null when outside them all, undefined when unchecked. */
  corridor(): Promise<string | null | undefined>;
  /** The nearest Metra station and its straight-line distance; null when none is near, undefined when unchecked. */
  railStation(): Promise<{ name: string; miles: number } | null | undefined>;
  /** IHDA's programs, limits and whether this tract is targeted; null when the list could not be read. */
  ihda(): Promise<IhdaHere | null>;
}
export interface FitAnswer {
  status: "potentially_eligible" | "manual_check" | "not_applicable" | "data_pending";
  statement: string;
  availability?: ApplicationAvailability;
  detailColumns?: Array<{ head: string; items: string[] }>;
}

const FOOD = "https://services2.arcgis.com/QUAsjBqieHEMNnZW/arcgis/rest/services/IL_CensusTracts_FoodAccess_0826/FeatureServer/0";
const HUD_ASSISTED = "https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services/MULTIFAMILY_PROPERTIES_ASSISTED/FeatureServer/0";
const CITY_LAND = "https://data.cityofchicago.org/resource/aksk-kvfp.json";
const here = path.dirname(fileURLToPath(import.meta.url));

/** House number, direction and street name, which both records and typed addresses share. */
export function streetKey(address: string | null | undefined): string | null {
  const m = String(address ?? "").toUpperCase().replace(/[.,]/g, " ")
    .match(/^\s*(\d+)(?:\s*-\s*\d+)?\s+(NORTH|SOUTH|EAST|WEST|N|S|E|W)\s+(?:DR\s+)?([A-Z0-9]+)/);
  return m ? `${m[1]} ${m[2][0]} ${m[3]}` : null;
}

/** The State's food access map also carries the Census poverty rate for the same tract. */
export async function findFoodTract(lat: number, lon: number, get: Fetcher): Promise<{ desert: "yes" | "no"; poverty: number | null }> {
  const tract = features(await get(pointQuery(FOOD, lat, lon, "IS_LILA,Poverty_Rate")))[0]?.attributes;
  if (!tract || tract.IS_LILA == null) throw new Error("No mapped tract here");
  return { desert: Number(tract.IS_LILA) === 1 ? "yes" : "no", poverty: tract.Poverty_Rate == null ? null : Number(tract.Poverty_Rate) };
}

export async function findCityLot(lat: number, lon: number, address: string | null | undefined, get: Fetcher): Promise<CityLot | null> {
  const d = 0.0008;
  const rows = await get(`${CITY_LAND}?${new URLSearchParams({
    $select: "pin,address,property_status,date_of_disposition,application_use,application_opens,application_deadline,application_url,latitude,longitude",
    $where: `latitude between ${lat - d} and ${lat + d} and longitude between ${lon - d} and ${lon + d}`, $limit: "200",
  })}`);
  if (!Array.isArray(rows)) throw new Error("Unexpected reply");
  const wanted = streetKey(address);
  // The same address, or with no address to compare, a lot center within about 25 feet.
  const hit = rows.find((r) => wanted ? streetKey(r.address) === wanted
    : turf.distance([lon, lat], [Number(r.longitude), Number(r.latitude)], { units: "meters" }) < 8);
  if (!hit) return null;
  const day = (v: unknown) => (v ? String(v).slice(0, 10) : undefined);
  return {
    pin: hit.pin, address: hit.address, status: hit.property_status, sold: day(hit.date_of_disposition), use: hit.application_use,
    opens: day(hit.application_opens), deadline: day(hit.application_deadline), url: hit.application_url?.url ?? hit.application_url,
  };
}

export async function findSection8(lat: number, lon: number, address: string | null | undefined, get: Fetcher): Promise<{ name: string; units: number } | null> {
  const found = features(await get(`${HUD_ASSISTED}/query?${new URLSearchParams({
    geometry: `${lon},${lat}`, geometryType: "esriGeometryPoint", inSR: "4326", distance: "150", units: "esriSRUnit_Meter",
    spatialRel: "esriSpatialRelIntersects", returnGeometry: "false", f: "json",
    outFields: "PROPERTY_NAME_TEXT,ADDRESS_LINE1_TEXT,TOTAL_ASSISTED_UNIT_COUNT,HAS_ACTIVE_ASSISTANCE_IND",
  })}`));
  const wanted = streetKey(address);
  const hit = found.map((f) => f.attributes).find((a) => wanted && a?.HAS_ACTIVE_ASSISTANCE_IND === "Y" && streetKey(a.ADDRESS_LINE1_TEXT) === wanted);
  return hit ? { name: hit.PROPERTY_NAME_TEXT, units: Number(hit.TOTAL_ASSISTED_UNIT_COUNT) } : null;
}

const CORRIDORS = "https://data.cityofchicago.org/resource/3tu3-iesz.geojson";
export async function findCorridor(lat: number, lon: number, get: Fetcher): Promise<string | null> {
  const rows = (await get(`${CORRIDORS}?${new URLSearchParams({ $select: "name", $where: `intersects(the_geom, 'POINT (${lon} ${lat})')` })}`) as any)?.features;
  if (!Array.isArray(rows)) throw new Error("Unexpected reply");
  return rows[0]?.properties?.name ?? null;
}

let areas: any;
onListChange("chicago_community_areas.geojson", () => { areas = undefined; });
export function communityAreaAt(lat: number, lon: number): { number: number; name: string } | null {
  areas ??= JSON.parse(fs.readFileSync(path.join(here, "data/chicago_community_areas.geojson"), "utf-8"));
  const hit = areas.features.find((f: any) => turf.booleanPointInPolygon([lon, lat], f));
  return hit ? { number: Number(hit.properties.area_numbe), name: hit.properties.community } : null;
}

/** The City's name for the community area a point is in, spelled for reading. */
export function neighborhoodAt(lat: number, lon: number): string | null {
  const area = communityAreaAt(lat, lon);
  return area ? COMMUNITY_AREA_NAMES[String(area.number)] ?? null : null;
}

/** Each fact is looked up once per check, and the public answers are saved for everyone. */
export function liveFacts(input: FitInput, get: Fetcher = fetchJson): FitFacts {
  const spot = [input.lat.toFixed(5), input.lon.toFixed(5)];
  const once = <T>(run: () => Promise<T>) => { let p: Promise<T> | undefined; return () => (p ??= run()); };
  // An empty answer is wrapped, because the shared cache never saves a bare null.
  const saved = async <T>(kind: string, key: unknown, days: number, run: () => Promise<T>, failed: T): Promise<T> => {
    try {
      const { remember } = await import("./sharedCache");
      return (await remember(kind, key, days, async () => ({ value: await run() }))).value;
    } catch (err) {
      console.warn(`[incentiveFit] ${kind} unavailable:`, (err as Error).message);
      return failed;
    }
  };
  const street = streetKey(input.address);
  const foodTract = once(() => saved("food-tract", spot, 30, () => findFoodTract(input.lat, input.lon, get), null));
  return {
    foodDesert: async () => (await foodTract())?.desert ?? "unknown",
    cityLot: once(() => saved<CityLot | null | undefined>("city-lot", [...spot, street], 1, () => findCityLot(input.lat, input.lon, input.address, get), undefined)),
    section8: once(() => saved<{ name: string; units: number } | null | undefined>("section8", [...spot, street], 14, () => findSection8(input.lat, input.lon, input.address, get), undefined)),
    communityArea: once(async () => communityAreaAt(input.lat, input.lon)),
    corridor: once(() => saved<string | null | undefined>("industrial-corridor", spot, 30, () => findCorridor(input.lat, input.lon, get), undefined)),
    ihda: async () => ihdaFor(input.tractGeoid),
    railStation: once(async () => {
      try {
        // Metra's own station list, already loaded for the transit section.
        const { findNearestTransit, initTransit, isTransitInitialized } = await import("./transit");
        if (!isTransitInitialized()) await initTransit();
        const near = findNearestTransit(input.lat, input.lon, 1).metra[0];
        return near ? { name: near.stopName, miles: near.distance } : null;
      } catch { return undefined; }
    }),
    poverty: once(async () => {
      // The report's own Census figures first, since they are already saved for this tract.
      if (input.tractGeoid) try {
        const { getOfficialACS } = await import("./officialDemographics");
        const row = (await getOfficialACS("tract", input.tractGeoid)).current;
        const below = Number(row.B17001_002E), all = Number(row.B17001_001E);
        if (row.B17001_002E != null && below >= 0 && all > 0) return (below / all) * 100;
      } catch { /* the State's map has the same Census figure */ }
      return (await foodTract())?.poverty ?? null;
    }),
  };
}

const yes = (statement: string): FitAnswer => ({ status: "potentially_eligible", statement });
const ask = (statement: string): FitAnswer => ({ status: "manual_check", statement: `The one thing to confirm: ${statement}` });
const no = (statement: string): FitAnswer => ({ status: "not_applicable", statement: `Not applicable. ${statement}` });
const unchecked = (what: string): FitAnswer => ({ status: "data_pending", statement: `${what} did not respond, so this could not be checked.` });
const longDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Both station loans need a railroad station, which CTA trains are not, within about half a mile. */
async function stationLoan(i: FitInput, f: FitFacts, loan: (where: string) => string): Promise<FitAnswer & { awaitingProjectType?: boolean }> {
  const station = await f.railStation();
  if (station === undefined) return unchecked("The Metra station list");
  if (!station || station.miles > 0.5) return no(`The project must be within a half mile of a railroad station, such as Metra. ${station ? `The nearest Metra station, ${station.name}, is ${station.miles.toFixed(1)} miles away` : "No Metra station is near here"}.`);
  // Without a chosen use, a county class of "commercial" is as likely a corner shop as a tower.
  if (!i.projectType && propertyKind(i)?.kind !== "apartments") return { status: "data_pending", statement: "Choose a planned use to check this program.", awaitingProjectType: true };
  return ask(loan(`${station.name} Metra station is ${station.miles.toFixed(2)} miles away, inside the half-mile limit`));
}

type Check = (input: FitInput, facts: FitFacts, today: string) => FitAnswer | Promise<FitAnswer>;
export const FIT_CHECKS: Record<string, Check> = {
  historic_freeze: (i) => {
    const work = "The work must cost at least 25% of the Assessor's market value within 24 months, and the State must approve it. The assessed value is then frozen for eight years and steps back up over four.";
    if (i.isOfficialLandmark || i.register?.place === "building") return ask(`whether you plan a major rehabilitation. This building is on ${i.isOfficialLandmark ? "the City's landmark list" : "the National Register"}. ${work}`);
    if (i.isLandmarkDistrict || i.register?.place === "district") return ask(`whether this building counts as contributing to its historic district${i.register?.name && i.register.place === "district" ? `, the ${i.register.name}` : ""}. ${work}`);
    if (i.isOfficialLandmark == null || i.isLandmarkDistrict == null || !i.register || i.register.status === "unknown") return unchecked("One of the landmark lists");
    return no("The home must be a Chicago Landmark, be on the National Register, or contribute to a historic district. Official records show none of these here.");
  },
  landmark_permit_waiver: (i) => {
    const how = "Ask before you pay for the permit. Simple permits can be waived automatically, and larger waivers need a City Council vote.";
    if (i.isOfficialLandmark) return yes(`This is a designated Chicago Landmark, and the City can waive building permit fees for landmarks. ${how}`);
    if (i.isLandmarkDistrict) return ask(`whether this building counts as contributing to its Chicago Landmark district. If so, the City can waive building permit fees. ${how}`);
    if (i.isOfficialLandmark == null || i.isLandmarkDistrict == null) return unchecked("The City's landmark list");
    return no("The waiver is only for Chicago Landmarks and contributing buildings in Chicago Landmark districts. City records show neither here.");
  },
  home_improvement: () => ask("whether you plan work that adds value, such as an addition or a finished attic. If so, up to $75,000 of the added value is left off your assessment for up to four years."),
  ihdaccess: async (i, f) => {
    const here = await f.ihda();
    // The card opens with the answer. What is left to confirm is the buyer's own income and credit.
    return here ? { status: "manual_check", ...ihdaCard(here, i.isCondo ? 1 : i.unitCount ?? (i.projectType === "Two-Flat" ? 2 : null)) } : unchecked("IHDA's program list");
  },
  bnah: async (_, f) => {
    const lot = await f.cityLot();
    if (lot === undefined) return unchecked("The City's land records");
    // The program began in 2018. A sale with no date counts only if the lot was in a recent sale round.
    const recent = lot && (lot.status === "Owned by City" || (lot.status === "Sold" && (lot.sold ?? lot.deadline ?? "") >= "2018"));
    if (!recent) return no("This grant is only for new homes built under a City land sale agreement. The City's land records do not show a recent City sale of this lot.");
    return ask("whether a new home here was built under a City land sale agreement, because the City's land records list this lot. If so, buyers earning up to 140% of the area median can get up to $100,000 and must live there for 10 years. The City's page does not say if funds are available now.");
  },
  tax_debt_relief: async (_, f) => {
    const area = await f.communityArea();
    if (!area || ![31, 43, 68].includes(area.number)) return no("This pilot covers only parts of the Lower West Side, Englewood and South Shore.");
    return { ...ask("whether this address is inside the pilot's boundary, and that you owe at least $500 in overdue property tax. It pays up to $5,000 for owners at or below the area median income."),
      availability: { state: "closed", verifiedOn: "2026-12-25", until: "2027-12-31", notice: "Applications for 2023 tax debt have closed. The City says 2024 debt goes to a lottery only if money is left." } };
  },
  voucher_tax_savings: async (_, f) => {
    const rate = await f.poverty();
    if (rate == null) return unchecked("The Census poverty figure for this tract");
    const shown = `${rate.toFixed(1)}% of residents here are below the poverty line`;
    if (rate >= 13) return no(`The building must be in a census tract where under 12% of residents are below the poverty line. ${shown}, by the latest Census estimate.`);
    const benefit = "If so, up to 19% of the building's assessed value can come off, depending on how many homes are rented to voucher holders. The CHA approves it each year.";
    return { ...ask(rate > 11 ? `the poverty rate on the CHA's own map, which must be under 12%. ${shown}, by the latest Census estimate. A home must also be rented to a voucher holder on January 1. ${benefit}`
      : `whether at least one home is rented to a voucher holder on January 1. The area qualifies: ${shown}, and the limit is 12%. ${benefit}`),
      availability: { state: "closed", verifiedOn: "2026-12-25", until: "2027-06-30", notice: "Applications for 2026 closed December 15, 2026. The CHA has not posted the 2027 date." } };
  },
  cic_north_lawndale: async (i, f) => {
    if ((await f.communityArea())?.number !== 29) return no("This loan is only for North Lawndale.");
    const small = i.unitCount === 5 ? " CIC's loan page says 5 or more homes, but its announcement says 6, so ask first." : "";
    return ask(`whether you are buying and fixing an existing apartment building. If so, this North Lawndale fund offers a 5.5% fixed construction loan for up to 24 months, plus an interest-only second loan.${small}`);
  },
  cic_woodlawn: async (i, f) => {
    if ((await f.communityArea())?.number !== 42) return no("This loan is only for Woodlawn.");
    const homes = i.unitCount ?? (i.projectType === "Two-Flat" ? 2 : null);
    if (homes != null && homes <= 4) return ask("whether you will build or fix this two- to four-unit building and sell it to a buyer at or below 120% of the area median income.");
    return ask("whether half the homes will rent at or below 80% of the area median income for 10 years. If so, this Woodlawn fund charges 2.5% during construction, for up to 24 months and up to 90% of cost.");
  },
  cook_class_7d: async (_, f) => {
    const desert = await f.foodDesert();
    if (desert === "unknown") return unchecked("The State's food desert map");
    if (desert === "no") return no("The store must be in a food desert, and the State's map does not show one here.");
    return ask("a City resolution saying the store needs this incentive. The State's map shows a food desert here, but the county checks a separate Illinois health department list. If approved, the store is assessed at 10% for 10 years instead of 25%, and it can be renewed once.");
  },
  grocery_initiative: async (_, f) => {
    const desert = await f.foodDesert();
    const rescue = desert === "yes" ? " This address is on the State's food desert map, so reopening a grocery store that closed here within the last 12 months may also qualify for a Grocery Rescue grant."
      : desert === "unknown" ? " The State's food desert map did not respond, so the Grocery Rescue grant could not be checked." : "";
    return ask(`whether this is an existing, independent grocery store with no more than four locations and fewer than 500 employees. If so, equipment grants cover energy-efficient refrigeration, heating, cooling and lighting.${rescue}`);
  },
  cook_class_s: async (_, f) => {
    const match = await f.section8();
    if (match === undefined) return unchecked("HUD's list of assisted buildings");
    if (!match) return no("HUD's list of assisted apartment buildings does not show a Section 8 contract at this address.");
    return ask(`whether the Section 8 contract was renewed under HUD's Mark Up To Market option. HUD lists ${match.name} at this address with ${match.units} assisted homes. If so, the residential part is assessed at a lower rate.`);
  },
  lead_line: (i) => {
    if (i.projectType === "Day Care Center") return ask("whether the building still has a lead water service line. If so, licensed daycares can get it replaced for free, with a new meter. If the space is rented, the building owner has to agree.");
    const waiver = "The City also waives up to $5,000 in permit fees for owners who replace the full line at their own cost.";
    return ask(i.role === "investor" || i.role === "owner_operator"
      ? `whether the building still has a lead water service line. The free replacement is for owners who live in the building. ${waiver}`
      : `household income. Owners who live in the building and earn 80% of the area median or less can get a lead water service line replaced for free, and there can be a waiting list. ${waiver}`);
  },
  shared_sidewalk: () => yes("Any property owner in the city can ask. The City replaces worn public sidewalk and the owner pays part of the cost, for less than a private contractor charges. Sidewalks over a vault do not qualify, and corner lots pay for both sides."),
  rrif: (i, f) => stationLoan(i, f, (where) => `whether this is a large development that is nearly ready to build. ${where}. Private investment must cover more than 20% of the cost, construction contracts must be ready to start within 90 days of the loan, and the project must bring the station new revenue, such as more riders. It is a long-term federal loan, not a grant.`),
  tifia: (i, f) => stationLoan(i, f, (where) => `whether the deadline has been extended. The law only covers station-area developments the U.S. Department of Transportation had approved as eligible by September 30, 2026. Congress has since extended transportation programs to March 19, 2027, and we could not confirm that this deadline moved too. ${where}. The project must also cost at least $10 million and include private investment. It is a federal loan, not a grant.`),
  liri: async (i, f) => {
    const corridor = await f.corridor();
    if (corridor === undefined) return unchecked("The City's industrial corridor map");
    if (!corridor) return no("This help is for businesses in the City's industrial corridors, and this address is not in one.");
    return yes(`This address is in the ${corridor} industrial corridor. The City pays a local nonprofit to help businesses here for free with permits, City services, and applying for grants and tax incentives.`);
  },
  neighborhood_business_network: (i) => yes(`The City pays local nonprofits in every ward to help business owners for free with licenses, business plans and applying for funding.${i.entityType === "nonprofit" ? " Nonprofits that give this kind of help can also apply to be paid for it. Applications for the latest round closed November 6, 2026." : ""}`),
  city_lot: async (_, f, today) => {
    const lot = await f.cityLot();
    if (lot === undefined) return unchecked("The City's land records");
    if (!lot || lot.status !== "Owned by City") return no("The City's land records do not list this as a City-owned lot.");
    const round = lot.deadline && lot.deadline >= today
      ? lot.opens && lot.opens > today ? ` The City takes applications for it from ${longDate(lot.opens)} to ${longDate(lot.deadline)}.` : ` The City is taking applications for it until ${longDate(lot.deadline)}.`
      : lot.deadline ? ` It was last offered in a round that closed ${longDate(lot.deadline)}.` : " The City's records show no sale round for it.";
    return ask(`whether the City will sell it to you. The City's land records list this lot, PIN ${lot.pin}, as City-owned.${round} City lots are sold through ChiBlockBuilder, in rounds that open April 1 and October 1.`);
  },
};

/** Runs after the rulebook. Programs with no place check fall back to the rulebook's open question. */
export async function checkFit(key: string, input: FitInput, facts: FitFacts, today: string): Promise<FitAnswer & { awaitingProjectType?: boolean }> {
  const rule = INCENTIVE_RULES[key];
  // Without a use or a county class there is nothing to judge fit by, except for someone buying a home to live in.
  if (!propertyKind(input) && input.role !== "owner_primary") return { status: "data_pending", statement: "Choose a planned use to check this program.", awaitingProjectType: true };
  const check = FIT_CHECKS[key];
  const units = input.unitCount;
  // A hotel or office has no homes to count.
  const homes = !["commercial", "industrial", "civic"].includes(propertyKind(input)?.kind ?? "");
  if (rule?.minUnits && homes && !(units && units > 0) && input.projectType !== "Two-Flat") {
    const place = check ? await check(input, facts, today) : null;
    if (place && ["not_applicable", "data_pending"].includes(place.status)) return place;
    return { status: "manual_check", statement: `The one thing to confirm: the number of homes. This needs ${rule.minUnits} or more, and no count was found for this property.` };
  }
  return check ? check(input, facts, today) : { status: "manual_check", statement: rule?.confirm ?? "Confirm this with the program." };
}
