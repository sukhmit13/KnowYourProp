
/**
 * The single rulebook for who a program is for. The report cards, the incentives
 * checker, the PDF and the Insight Report all read it, so change a rule here only.
 *
 * Each rule says which kinds of property a program can help, why others are ruled
 * out, and the official page that says so. `confirm` is used only when one specific
 * fact we cannot look up decides the answer.
 */
export type PropertyKind = "home" | "apartments" | "mixed" | "commercial" | "industrial" | "civic";

export interface IncentiveContext {
  role?: string | null;
  transactionType?: string | null;
  isCondo?: boolean | null;
  projectCategory?: string | null;
  projectType?: string | null;
  /** Cook County assessor class, used only until the buyer picks a use. */
  propertyClass?: string | null;
  unitCount?: number | null;
}

export interface IncentiveRule {
  fits: readonly PropertyKind[];
  why: string;
  source: { label: string; url: string };
  minUnits?: number;
  unitsNote?: string;
  ownerOccupantOnly?: boolean;
  confirm?: string;
  /** Uses the program itself names as not eligible, although their kind of property fits. */
  notUses?: { uses: readonly string[]; why: string };
}

const HOMES = ["Detached House", "Townhouse", "Two-Flat", "Accessory Dwelling Unit (ADU)", "Additional Dwelling Unit"];
// For-profit operators listed under "Public and Civic" that occupy ordinary commercial space.
const COMMERCIAL_CIVIC = ["Day Care Center", "Nursing Home / Skilled Nursing Care", "Assisted Living (Elderly Custodial Care)"];
const INDUSTRIAL_CLASSES = new Set(["550", "580", "581", "583", "587", "589", "593", "663", "670", "679"]);

const NOF_EXCLUDED = ["Day Care Center", "School (Private K-12)", "Religious Assembly (Church, Temple, Mosque)", "Emergency Shelter", "Domestic Violence Residence / Shelter", "Interim Housing", "Residential Support Services"];

const KIND_LABEL: Record<PropertyKind, string> = {
  home: "a one- to six-unit home", apartments: "an apartment building", mixed: "a mixed-use building",
  commercial: "a commercial property", industrial: "an industrial property", civic: "a civic or nonprofit use",
};

/** The chosen use always wins; the assessor's class only fills in until one is chosen. */
export function propertyKind(ctx: IncentiveContext): { kind: PropertyKind; from: "use" | "class" } | null {
  const use = ctx.projectType ?? "";
  const category = ctx.projectCategory ?? "";
  if (use || category) {
    if (COMMERCIAL_CIVIC.includes(use)) return { kind: "commercial", from: "use" };
    if (use === "Artist Live/Work Space") return { kind: "mixed", from: "use" };
    if (HOMES.includes(use)) return { kind: "home", from: "use" };
    if (category === "Residential") return { kind: "apartments", from: "use" };
    if (category.startsWith("Commercial") || category === "Vehicular") return { kind: "commercial", from: "use" };
    if (category === "Industrial") return { kind: "industrial", from: "use" };
    if (category === "Public and Civic") return { kind: "civic", from: "use" };
    return null;
  }
  const cls = String(ctx.propertyClass ?? "").replace(/\D/g, "").slice(0, 3);
  if (cls.length !== 3) return null;
  if (cls === "212" || cls === "318") return { kind: "mixed", from: "class" };
  if (INDUSTRIAL_CLASSES.has(cls)) return { kind: "industrial", from: "class" };
  if (cls[0] === "2") return { kind: "home", from: "class" };
  if (cls[0] === "3" || cls[0] === "9") return { kind: "apartments", from: "class" };
  if (cls[0] === "4") return { kind: "civic", from: "class" };
  if (cls[0] === "5") return { kind: "commercial", from: "class" };
  return null;
}

const BUSINESS = ["mixed", "commercial", "industrial", "civic"] as const;
const RENTAL = ["apartments", "mixed"] as const;
const HOUSING = ["home", "apartments", "mixed"] as const;
const ALL = [...HOUSING, "commercial", "industrial", "civic"] as const;

const ASSESSOR = { label: "Cook County Assessor", url: "https://www.cookcountyassessoril.gov/incentives-special-properties" };
const AFFORDABLE_UNITS = "It is for affordable apartment developments. We screen out buildings under 7 units because the program is rarely practical at that size.";
const HUD_QCT = { label: "HUD", url: "https://www.huduser.gov/portal/datasets/qct.html" };

const ENERGY = { label: "Peoples Gas", url: "https://www.peoplesgasdelivery.com/savings/rebates-multifamily" };

export const INCENTIVE_RULES: Record<string, IncentiveRule> = {
  "enterprise-zone": { fits: ALL, why: "", source: { label: "Illinois DCEO", url: "https://dceo.illinois.gov/expandrelocate/incentives/taxassistance/enterprisezone.html" } },
  class6b: { fits: ["industrial"], why: "Class 6b is for industrial buildings only.", source: ASSESSOR },
  class7: { fits: ["mixed", "commercial"], why: "Class 7a and 7b are for commercial projects only.", source: ASSESSOR },
  cook_class_7c: { fits: ["mixed", "commercial"], why: "Class 7c is for commercial property only.", source: ASSESSOR },
  cook_class_8: {
    fits: ["mixed", "commercial", "industrial"], why: "Class 8 is for commercial and industrial property only.", source: ASSESSOR,
    confirm: "The one thing to confirm: the area must be certified as severely stagnant, and that certification is not automatic anywhere in Chicago.",
  },
  cook_class_c: {
    fits: ["mixed", "commercial", "industrial"], why: "Class C is for cleaning up contaminated commercial or industrial property.", source: ASSESSOR,
    confirm: "The one thing to confirm: the site must have documented contamination. Without it, this does not apply.",
  },
  cook_class_l: { fits: ["apartments", "mixed", "commercial", "industrial", "civic"], why: "Class L is for commercial, industrial, multi-family or nonprofit landmark buildings, not individual homes.", source: ASSESSOR },
  cook_class_9: { fits: RENTAL, minUnits: 7, why: "Class 9 is for affordable multi-family rental housing.", source: ASSESSOR },
  ahsap: { fits: RENTAL, minUnits: 7, why: "This assessment program is for multi-family rental buildings.", source: ASSESSOR },
  lihtc: { fits: RENTAL, minUnits: 7, unitsNote: AFFORDABLE_UNITS, why: "This credit is for affordable rental housing developments.", source: HUD_QCT },
  qct: { fits: RENTAL, minUnits: 7, unitsNote: AFFORDABLE_UNITS, why: "This map only matters for affordable rental developments using the Low-Income Housing Tax Credit.", source: HUD_QCT },
  dda: { fits: RENTAL, minUnits: 7, unitsNote: AFFORDABLE_UNITS, why: "This map only matters for affordable rental developments using the Low-Income Housing Tax Credit.", source: HUD_QCT },
  ihda_iahtc: { fits: RENTAL, minUnits: 7, unitsNote: AFFORDABLE_UNITS, why: "This credit is for donations to affordable housing developments.", source: { label: "IHDA", url: "https://www.ihda.org/developers/tax-credits/illinois-affordable-housing-tax-credit/" } },
  aro: { fits: RENTAL, minUnits: 10, why: "The Affordable Requirements Ordinance covers residential projects of 10 or more units.", source: { label: "City of Chicago", url: "https://www.chicago.gov/ARO" } },
  nmtc: { fits: BUSINESS, why: "Federal rules bar this credit for residential rental buildings, meaning those that get 80% or more of their rent from homes.", source: { label: "26 CFR 1.45D-1", url: "https://www.law.cornell.edu/cfr/text/26/1.45D-1" } },
  hubzone: { fits: ["mixed", "commercial", "industrial"], why: "HUBZone certifies small businesses that seek federal contracts. It gives nothing to a housing or civic property.", source: { label: "SBA", url: "https://www.sba.gov/federal-contracting/contracting-assistance-programs/hubzone-program" } },
  sbif: { fits: BUSINESS, why: "The City states that residential projects are not eligible for SBIF grants.", source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/depts/dcd/supp_info/small_business_improvementfundsbif.html" } },
  tif: {
    fits: ["apartments", ...BUSINESS], why: "Being in a TIF district does not by itself pay anything to the owner of a small residential building.",
    source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/depts/dcd/provdrs/tif.html" },
  },
  nof: { fits: ["mixed", "commercial", "civic"], why: "The City does not award these grants for residential, manufacturing or industrial uses.",
    notUses: { uses: NOF_EXCLUDED, why: "The City does not award these grants to social service organizations, schools, daycare centers or places of worship." },
    source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/sites/neighborhood-opportunity-fund/home.html" } },
  cdg: { fits: BUSINESS, why: "The City does not award these grants to projects that are only residential.", source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/sites/community-development-grant/home/FAQs.html" } },
  mmrp: { fits: HOUSING, why: "This program is for residential buildings.", source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/depts/doh/provdrs/lenders/svcs/micro-market-recovery-program.html" } },
  "cha-opportunity": { fits: HOUSING, why: "This designation is for homes rented to voucher holders.", source: { label: "Chicago Housing Authority", url: "https://www.thecha.org/" } },
  adu: { fits: HOUSING, why: "Additional dwelling units can only be added to residential buildings.", source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/sites/additional-dwelling-units-ordinance/home.html" } },
  ssa: { fits: BUSINESS, why: "SSA grants and services are for storefronts and businesses. The SSA levy may still appear on the tax bill.", source: { label: "City of Chicago", url: "https://data.cityofchicago.org/d/cmr6-dn8c" } },
  industrial_corridor: { fits: ["industrial"], why: "Industrial corridor programs are for industrial businesses.", source: { label: "City of Chicago", url: "https://data.cityofchicago.org/d/3tu3-iesz" } },
  r3: { fits: ["civic"], why: "R3 grants pay organizations to deliver community services. They do not fund property purchases or private projects.", source: { label: "Illinois R3", url: "https://r3.illinois.gov/" } },
  homegrown: { fits: HOUSING, ownerOccupantOnly: true, why: "HomeGrown helps people buy a home to live in.", source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/depts/doh/provdrs/homebuyers/svcs/HomeGrown.html" } },
  taxsmart_mcc: { fits: HOUSING, ownerOccupantOnly: true, why: "TaxSmart helps people buy a home to live in.", source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/depts/doh/provdrs/homebuyers.html" } },
  solar_for_all: {
    fits: ["home", "apartments", "mixed", "civic"], why: "Illinois Solar for All serves income-eligible homes, nonprofits and public facilities.",
    source: { label: "Illinois Solar for All", url: "https://www.illinoissolarforall.org/" },
    confirm: "The one thing to confirm: household income. The people living here generally must earn 80% of the area median or less.",
  },
  multifamily_energy: { fits: HOUSING, minUnits: 3, why: "These utility rebates are for residential buildings with three or more homes.", source: ENERGY },
  ifa_irb: { fits: ["industrial"], why: "These bonds finance industrial and manufacturing projects.", source: { label: "Illinois Finance Authority", url: "https://www.il-fa.com/" } },
  dceo_micro: { fits: ["industrial"], why: "This credit is for semiconductor and chip manufacturers.", source: { label: "Illinois DCEO", url: "https://dceo.illinois.gov/" } },
  ifa_cpace: { fits: ["apartments", ...BUSINESS], minUnits: 5, why: "State law limits C-PACE to commercial, industrial and nonprofit property and apartment buildings of 5 or more units.", source: { label: "50 ILCS 50/5", url: "https://ilga.gov/legislation/ilcs/documents/005000500K5.htm" } },
  dceo_baps: {
    fits: ["commercial", "industrial"], why: "Prime Sites grants are for companies relocating to or expanding in Illinois.",
    source: { label: "Illinois DCEO", url: "https://dceo.illinois.gov/aboutdceo/grantopportunities/2608-2023.html" },
    confirm: "The one thing to confirm: this must be a major company relocation or expansion. Awards run from $250,000 to $25 million.",
  },
};

/**
 * Only the property facts that can change an answer. The county class stands in until a use is
 * chosen, and for a business or civic use a unit count matters only from three homes up.
 */
export function screeningFacts(ctx: IncentiveContext): { unitCount: number | null; propertyClass: string | null } {
  const found = propertyKind({ projectCategory: ctx.projectCategory, projectType: ctx.projectType });
  const business = !!found && ["commercial", "industrial", "civic"].includes(found.kind);
  const units = ctx.unitCount ?? null;
  return {
    unitCount: business && units != null && units < 3 ? null : units,
    propertyClass: ctx.projectCategory || ctx.projectType ? null : ctx.propertyClass ?? null,
  };
}

export interface RuleOutcome { state: 1 | 3; badge: string; note: string }

/** Rules a program out for this buyer and property, or returns undefined when it can stay. */
export function ruleOut(key: string, ctx: IncentiveContext): RuleOutcome | undefined {
  const rule = INCENTIVE_RULES[key];
  if (!rule) return undefined;
  if (rule.ownerOccupantOnly && ctx.role && ["investor", "owner_operator"].includes(ctx.role)) {
    return { state: 3, badge: "Owner-Occupants Only", note: `Not applicable. ${rule.why} You told us this is not your primary residence.` };
  }
  const found = propertyKind(ctx);
  if (found && !rule.fits.includes(found.kind)) {
    const basis = found.from === "use"
      ? `You chose ${ctx.projectType || ctx.projectCategory}.`
      : `The county classes this as ${KIND_LABEL[found.kind]}. Pick a different planned use if that will change.`;
    return { state: 3, badge: "Not for This Use", note: `Not applicable. ${rule.why} ${basis}` };
  }
  if (rule.notUses && ctx.projectType && rule.notUses.uses.includes(ctx.projectType)) {
    return { state: 3, badge: "Not for This Use", note: `Not applicable. ${rule.notUses.why} You chose ${ctx.projectType}.` };
  }
  // A chosen two-flat or house already says how many homes there are.
  const units = ctx.unitCount ?? (key === "multifamily_energy" && HOMES.includes(ctx.projectType ?? "") ? (ctx.projectType === "Two-Flat" ? 2 : 1) : null);
  // A unit minimum only says something about housing; a storefront's "0 units" is not a failure.
  if (rule.minUnits && !ctx.isCondo && units != null && Number.isFinite(units) && units > 0 &&
      units < rule.minUnits && (found?.kind === "apartments" || rule.fits === RENTAL || rule.fits === HOUSING)) {
    return {
      state: 3, badge: `Needs ${rule.minUnits}+ Units`,
      note: `Not applicable. ${rule.unitsNote ?? `${rule.why} The minimum is ${rule.minUnits} units.`} This property has ${units}.`,
    };
  }
  return undefined;
}

export interface HistoricRecord {
  isOfficialLandmark?: boolean | null;
  isLandmarkDistrict?: boolean | null;
  register?: { status: "yes" | "no" | "unknown"; name?: string; place?: "building" | "district" } | null;
}
const NATIONAL_REGISTER = { label: "National Register of Historic Places, City of Chicago copy", url: "https://data.cityofchicago.org/d/bqx3-yhry" };

/**
 * What the official records say about a historic program. Class L follows City landmark
 * status; the federal and Illinois credits follow the National Register. A color in the
 * Chicago Historic Resources Survey is not a designation and unlocks neither.
 */
export function historicMatch(key: string, rec: HistoricRecord): { status: "potentially_eligible" | "manual_check" | "not_applicable"; note?: string; source: IncentiveRule["source"] } {
  if (key === "cook_class_l") {
    const source = INCENTIVE_RULES.cook_class_l.source;
    if (rec.isOfficialLandmark) return { status: "potentially_eligible", source };
    if (rec.isLandmarkDistrict) return { status: "manual_check", source, note: "The one thing to confirm: whether this building is listed as a contributing building in its Chicago Landmark district. Class L needs that and a substantial rehabilitation." };
    if (rec.isOfficialLandmark === null || rec.isLandmarkDistrict === null) return { status: "manual_check", source, note: "The City's landmark lists could not be checked for this address. Class L needs a designated landmark or a contributing building in a landmark district." };
    return { status: "not_applicable", source, note: "Not applicable. Class L needs a designated landmark or a contributing building in a landmark district. City records show neither here, and a historic survey rating is not a designation." };
  }
  const source = NATIONAL_REGISTER;
  const reg = rec.register;
  if (!reg || reg.status === "unknown") return { status: "manual_check", source, note: "The National Register list could not be reached, so this was not checked. The credit needs a building that is listed or contributes to a listed district." };
  if (reg.place === "building") return { status: "potentially_eligible", source, note: `Potentially eligible. ${reg.name} is listed on the National Register. The credit also needs a certified rehabilitation of an income-producing building.` };
  if (reg.place === "district") return { status: "manual_check", source, note: `The one thing to confirm: whether this building contributes to the ${reg.name}, which is on the National Register. The credit also needs a certified rehabilitation of an income-producing building.` };
  // 26 USC 47(c)(3)(B)(ii): a locally designated district counts too, but only if the Interior Department certified it.
  if (rec.isLandmarkDistrict) return { status: "manual_check", source, note: "The one thing to confirm: whether the National Park Service has certified this Chicago Landmark district. The district is not on the National Register, and only certified local districts count." };
  if (rec.isLandmarkDistrict === null) return { status: "manual_check", source, note: "This address is not on the National Register, but the City's landmark district list could not be checked. A certified local district can also qualify." };
  return { status: "not_applicable", source, note: "Not applicable. This credit needs a building that is on the National Register of Historic Places or contributes to a listed district, and this address is in neither." };
}
