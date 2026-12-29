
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
  /** "nonprofit" or "for_profit". Left empty it never rules a program out by itself. */
  entityType?: string | null;
  isCondo?: boolean | null;
  projectCategory?: string | null;
  projectType?: string | null;
  /** Cook County assessor class, used only until the buyer picks a use. */
  propertyClass?: string | null;
  unitCount?: number | null;
}

export const isEntityType = (v: unknown): v is "nonprofit" | "for_profit" => v === "nonprofit" || v === "for_profit";

export interface IncentiveRule {
  fits: readonly PropertyKind[];
  why: string;
  source: { label: string; url: string };
  minUnits?: number;
  unitsNote?: string;
  ownerOccupantOnly?: boolean;
  confirm?: string;
  maxUnits?: number;
  /** The owner of the building has to apply, so a tenant cannot use it. */
  ownerApplies?: boolean;
  /** Building-level work or buildings, which one condo unit cannot apply for. */
  notCondo?: boolean;
  /** The only kind of organization the program takes, and why. */
  /** A nonprofit can use it whatever it does with the building. */
  nonprofitAnyUse?: boolean;
  onlyFor?: { entity: "nonprofit" | "for_profit"; why: string };
  /** Any other requirement the answers already settle. State 1 means one fact is still open. */
  bar?: (ctx: IncentiveContext) => { badge: string; why: string; state?: 1 } | undefined;
  /** Uses the program itself names as not eligible, although their kind of property fits. */
  notUses?: { uses: readonly string[]; why: string };
}

const HOMES = ["Detached House", "Townhouse", "Two-Flat", "Accessory Dwelling Unit (ADU)", "Additional Dwelling Unit"];
// For-profit operators listed under "Public and Civic" that occupy ordinary commercial space.
const COMMERCIAL_CIVIC = ["Day Care Center", "Nursing Home / Skilled Nursing Care", "Assisted Living (Elderly Custodial Care)"];
const INDUSTRIAL_CLASSES = new Set(["550", "580", "581", "583", "587", "589", "593", "663", "670", "679"]);

const NOF_EXCLUDED = ["Day Care Center", "Social Services / Non-Profit", "After-School Program", "School (Private K-12)", "Religious Assembly (Church, Temple, Mosque)", "Emergency Shelter", "Domestic Violence Residence / Shelter", "Interim Housing", "Residential Support Services"];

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
    if (use === "Artist Live/Work Space" || category === "Mixed-Use") return { kind: "mixed", from: "use" };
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

/** Renting the space or the apartment, as opposed to buying it or leasing it out. */
export const isTenant = (ctx: IncentiveContext) => ctx.role === "renter" || /^leasing(_commercial|_residential)?$/.test(ctx.transactionType ?? "");
const BUSINESS = ["mixed", "commercial", "industrial", "civic"] as const;
const RENTAL = ["apartments", "mixed"] as const;
const HOUSING = ["home", "apartments", "mixed"] as const;
const ALL = [...HOUSING, "commercial", "industrial", "civic"] as const;

const ASSESSOR = { label: "Cook County Assessor", url: "https://www.cookcountyassessoril.gov/incentives-special-properties" };
const AFFORDABLE_UNITS = "It is for affordable apartment developments. We screen out buildings under 7 units because the program is rarely practical at that size.";
const HUD_QCT = { label: "HUD", url: "https://www.huduser.gov/portal/datasets/qct.html" };

const ENERGY = { label: "Peoples Gas", url: "https://www.peoplesgasdelivery.com/savings/rebates-multifamily" };

const isBuyer = (ctx: IncentiveContext) => ctx.transactionType == null || ctx.transactionType === "purchasing";
const onlyUse = (uses: readonly string[], why: string) => (ctx: IncentiveContext) =>
  ctx.projectType && !uses.includes(ctx.projectType) ? { badge: "Not for This Use", why: `${why} You chose ${ctx.projectType}.` } : undefined;
const GROCERY = ["Grocery Store / Supermarket"];
// Existing buildings whose county class means fuel, vehicle service or industry was there.
const LIKELY_CONTAMINATED = new Set(["522", "523", ...Array.from(INDUSTRIAL_CLASSES)]);
const countyClass = (ctx: IncentiveContext) => String(ctx.propertyClass ?? "").replace(/\D/g, "").slice(0, 3);
// Uses that can plausibly sell to the federal government. Shops, restaurants and clinics serve the public.
const FEDERAL_SELLERS = ["Office (Professional / Business)", "Coworking Space", "Building Maintenance Services", "Business Support Services (Copy, Print, Mail)", "Communications Services (Broadcasting Studio)", "Building Materials Sales"];
const LARGE_EMPLOYERS = ["Office (Professional / Business)"];
/** Vacant for a year, new or rebuilt: the three routes into the county's commercial incentives. */
const COMMERCIAL_WORK = "whether you will build new, substantially rehabilitate, or reoccupy space that has been empty for 12 months or more.";
const AFFORDABLE_DEAL = "whether you will rent a set share of the homes to lower-income households for years.";
const ARTS_GROUPS = { entity: "nonprofit", why: "These grants are for arts nonprofits and government arts organizations." } as const;
// The kinds of project that can carry a federal credit agreement. Shops and small buildings cannot.
const LARGE_PROJECTS = ["Multi-Unit Residential", "Elderly Housing", "Mixed-Use (residential + commercial)", "Hotel / Motel", "Office (Professional / Business)", "Hospital", "College / University", "Entertainment / Spectator Sports (Large)"];
const STATION_LOANS = {
  ownerApplies: true, notCondo: true, fits: ["apartments", "mixed", "commercial", "civic"], minUnits: 20,
  bar: (ctx: IncentiveContext) => ctx.role === "owner_primary" ? { badge: "Developers Only", why: "These federal loans are for developers, not for someone buying a home." }
    : ctx.role === "owner_operator" && ctx.projectType === "Office (Professional / Business)" ? { badge: "Developers Only", why: "These federal loans are for developers of large projects, not for a business buying its own office." }
    : ctx.projectType && !LARGE_PROJECTS.includes(ctx.projectType) ? { badge: "Not for This Use", why: `These federal loans are for large developments, such as apartments, hotels or offices. You chose ${ctx.projectType}.` } : undefined,
} as const;
const TENANT_NOTE = "The building owner has to apply. You told us you are leasing.";

export const INCENTIVE_RULES: Record<string, IncentiveRule> = {
  "enterprise-zone": { fits: ALL, why: "", source: { label: "Illinois DCEO", url: "https://dceo.illinois.gov/expandrelocate/incentives/taxassistance/enterprisezone.html" } },
  class6b: { ownerApplies: true, fits: ["industrial"], why: "Class 6b is for industrial buildings only.", source: ASSESSOR },
  class7: { ownerApplies: true, fits: ["mixed", "commercial"], why: "Class 7a and 7b are for commercial projects only.", source: ASSESSOR },
  cook_class_7c: {
    ownerApplies: true, fits: ["mixed", "commercial"], why: "Class 7c is for commercial property only.", source: ASSESSOR,
    confirm: `The one thing to confirm: ${COMMERCIAL_WORK} An ordinary purchase does not qualify. The county also wants a City resolution, and proof that the property's value or taxes fell or stayed flat in three of the last six years.`,
  },
  cook_class_8: {
    ownerApplies: true, fits: ["mixed", "commercial", "industrial"], why: "Class 8 is for commercial and industrial property only.", source: ASSESSOR,
    bar: () => ({ badge: "Needs a Certified Area", why: "The City must first get the area certified as severely stagnant. That is automatic only in five south suburban townships, and nothing in the records we check shows a certified area here." }),
  },
  cook_class_c: {
    ownerApplies: true, fits: ["mixed", "commercial", "industrial"], why: "Class C is for cleaning up contaminated commercial or industrial property.", source: ASSESSOR,
    bar: (ctx) => LIKELY_CONTAMINATED.has(countyClass(ctx)) ? undefined : { badge: "No Sign of Contamination", why: "Class C is only for sites with documented contamination that get a state cleanup letter. The county does not class this property as a gas station, garage or industrial building, so nothing here points to one." },
    confirm: "The one thing to confirm: documented contamination. The county classes this as a gas station, garage or industrial property, where it is common, but Class C needs an environmental report and a state cleanup letter.",
  },
  cook_class_l: { ownerApplies: true, fits: ["apartments", "mixed", "commercial", "industrial", "civic"], why: "Class L is for commercial, industrial, multi-family or nonprofit landmark buildings, not individual homes.", source: ASSESSOR },
  cook_class_9: {
    ownerApplies: true, fits: RENTAL, minUnits: 7, why: "Class 9 is for affordable multi-family rental housing.", source: ASSESSOR,
    confirm: "The one thing to confirm: whether you will build new or do a major rehabilitation, and rent at least 35% of the homes to households at or below 80% of the area median income. If so, the assessed rate is 10%.",
  },
  ahsap: {
    ownerApplies: true, fits: RENTAL, minUnits: 7, why: "This assessment program is for multi-family rental buildings.", source: ASSESSOR,
    confirm: `The one thing to confirm: ${AFFORDABLE_DEAL} It also needs new construction or qualifying rehabilitation. Tiers 1 to 3 give different savings, and Tier 3 is only for certain areas.`,
  },
  lihtc: { ownerApplies: true, confirm: `The one thing to confirm: ${AFFORDABLE_DEAL} The credit is awarded to a planned affordable housing development, not to an ordinary rental purchase.`, fits: RENTAL, minUnits: 7, unitsNote: AFFORDABLE_UNITS, why: "This credit is for affordable rental housing developments.", source: HUD_QCT },
  qct: { ownerApplies: true, fits: RENTAL, minUnits: 7, unitsNote: AFFORDABLE_UNITS, why: "This map only matters for affordable rental developments using the Low-Income Housing Tax Credit.", source: HUD_QCT },
  dda: { ownerApplies: true, fits: RENTAL, minUnits: 7, unitsNote: AFFORDABLE_UNITS, why: "This map only matters for affordable rental developments using the Low-Income Housing Tax Credit.", source: HUD_QCT },
  ihda_iahtc: { ownerApplies: true, confirm: `The one thing to confirm: ${AFFORDABLE_DEAL} The donation behind the credit must go to a nonprofit housing sponsor. The credit is awarded to a planned affordable housing development, not to an ordinary rental purchase.`, fits: RENTAL, minUnits: 7, unitsNote: AFFORDABLE_UNITS, why: "This credit is for donations to affordable housing developments.", source: { label: "IHDA", url: "https://www.ihda.org/developers/tax-credits/illinois-affordable-housing-tax-credit/" } },
  aro: { ownerApplies: true, fits: RENTAL, minUnits: 10, why: "The Affordable Requirements Ordinance covers residential projects of 10 or more units.", confirm: "The one thing to confirm: whether your project needs a zoning change, City land, City money or a downtown planned development. The ordinance requires affordable homes only when a project of 10 or more units uses one of these, so simply buying a building does not trigger it.", source: { label: "City of Chicago", url: "https://www.chicago.gov/ARO" } },
  nmtc: { fits: BUSINESS, why: "Federal rules bar this credit for residential rental buildings, meaning those that get 80% or more of their rent from homes.", bar: () => ({ state: 1, badge: "One Thing to Confirm", why: "The one thing to confirm: whether a lender called a CDE will take the project. CDEs hold the credits and choose which projects to fund, so being in a qualified tract is only the first step." }),
    source: { label: "26 CFR 1.45D-1", url: "https://www.law.cornell.edu/cfr/text/26/1.45D-1" } },
  hubzone: { onlyFor: { entity: "for_profit", why: "HUBZone certifies small businesses, and SBA rules define those as organized for profit." }, fits: ["mixed", "commercial", "industrial"], why: "HUBZone certifies small businesses that seek federal contracts. It gives nothing to a housing or civic property.",
    bar: (ctx) => !ctx.projectType || propertyKind(ctx)?.kind === "industrial" || FEDERAL_SELLERS.includes(ctx.projectType) ? undefined
      : { badge: "Not for This Use", why: `HUBZone only helps small businesses that sell to the federal government. ${ctx.projectType} serves the public.` }, source: { label: "SBA", url: "https://www.sba.gov/federal-contracting/contracting-assistance-programs/hubzone-program" } },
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
  adu: { ownerApplies: true, fits: HOUSING, why: "Additional dwelling units can only be added to residential buildings.", source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/sites/additional-dwelling-units-ordinance/home.html" } },
  ssa: { fits: BUSINESS, why: "SSA grants and services are for storefronts and businesses. The SSA levy may still appear on the tax bill.", source: { label: "City of Chicago", url: "https://data.cityofchicago.org/d/cmr6-dn8c" } },
  industrial_corridor: { fits: ["industrial"], why: "Industrial corridor programs are for industrial businesses.", source: { label: "City of Chicago", url: "https://data.cityofchicago.org/d/3tu3-iesz" } },
  r3: { fits: ["civic"], why: "R3 grants pay organizations to deliver community services. They do not fund property purchases or private projects.", source: { label: "Illinois R3", url: "https://r3.illinois.gov/" } },
  homegrown: { fits: HOUSING, ownerOccupantOnly: true, why: "HomeGrown helps people buy a home to live in.", source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/depts/doh/provdrs/homebuyers/svcs/HomeGrown.html" } },
  taxsmart_mcc: { fits: HOUSING, ownerOccupantOnly: true, why: "TaxSmart helps people buy a home to live in.", source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/depts/doh/provdrs/homebuyers.html" } },
  solar_for_all: {
    nonprofitAnyUse: true,
    // Organizations are judged by what they do and where they are, not by household income.
    bar: (ctx) => ctx.entityType !== "nonprofit" && propertyKind(ctx)?.kind !== "civic" ? undefined
      : ctx.entityType === "for_profit" ? { badge: "Nonprofits Only", why: "For anything other than homes, this program is only for nonprofits and public facilities." }
      : { state: 1, badge: "One Thing to Confirm", why: "The one thing to confirm: whether this is a nonprofit or public facility that provides critical services, such as a food pantry, senior center, library or house of worship. It must also be in or next to an income-eligible or environmental justice community on the program's map." },
    fits: ["home", "apartments", "mixed", "civic"], why: "Illinois Solar for All serves income-eligible homes, nonprofits and public facilities.",
    source: { label: "Illinois Solar for All", url: "https://www.illinoissolarforall.org/" },
    confirm: "The one thing to confirm: household income. The people living here generally must earn 80% of the area median or less.",
  },
  multifamily_energy: { ownerApplies: true, fits: HOUSING, minUnits: 3, why: "These utility rebates are for residential buildings with three or more homes.", source: ENERGY },
  ifa_irb: { fits: ["industrial"], why: "These bonds finance industrial and manufacturing projects.",
    bar: onlyUse(["Manufacturing (Light)", "Manufacturing (Heavy)", "Brewery / Distillery / Winery (Production)", "Food Production / Commercial Kitchen"], "These bonds are for manufacturers."), source: { label: "Illinois Finance Authority", url: "https://www.il-fa.com/" } },
  dceo_micro: { fits: ["industrial"], why: "This credit is for semiconductor and chip manufacturers.",
    bar: onlyUse(["Manufacturing (Light)", "Manufacturing (Heavy)"], "This credit is for semiconductor and chip manufacturers."),
    confirm: "The one thing to confirm: this only fits a company making semiconductors, microchips or their parts. In a certified area, Cook County can also cut such a plant's assessment to 10% for 30 years (Class 8 MICRO).", source: { label: "Illinois DCEO", url: "https://dceo.illinois.gov/" } },
  ifa_cpace: { ownerApplies: true, confirm: "The one thing to confirm: whether you plan energy, renewable or water improvements. C-PACE is long-term financing for that work, repaid through the property tax bill. It is a loan, not a grant.", fits: ["apartments", ...BUSINESS], minUnits: 5, why: "State law limits C-PACE to commercial, industrial and nonprofit property and apartment buildings of 5 or more units.", source: { label: "50 ILCS 50/5", url: "https://ilga.gov/legislation/ilcs/documents/005000500K5.htm" } },
  dceo_baps: {
    fits: ["commercial", "industrial"], why: "Prime Sites grants are for companies relocating to or expanding in Illinois.",
    bar: (ctx) => !ctx.projectType || propertyKind(ctx)?.kind === "industrial" || LARGE_EMPLOYERS.includes(ctx.projectType) ? undefined
      : { badge: "Not for This Use", why: `Prime Sites grants, from $250,000 to $25 million, are for major company relocations and expansions. You chose ${ctx.projectType}.` },
    source: { label: "Illinois DCEO", url: "https://dceo.illinois.gov/aboutdceo/grantopportunities/2608-2023.html" },
    confirm: "The one thing to confirm: this must be a major company relocation or expansion. Awards run from $250,000 to $25 million.",
  },
  // ── Added December 2026. Place checks for these are in server/incentiveFit.ts. ──
  historic_freeze: {
    ownerApplies: true, ownerOccupantOnly: true, fits: HOUSING, maxUnits: 6, why: "The historic home tax freeze is for owners who live in a historic home of up to six units.",
    source: { label: "Illinois State Historic Preservation Office", url: "https://dnrhistoric.illinois.gov/preserve/taxfreeze.html" },
  },
  landmark_permit_waiver: { fits: ALL, why: "", source: { label: "City of Chicago, landmark incentives", url: "https://www.chicago.gov/content/dam/city/depts/dcd/general/Landmarks/Incentives_Flyer.pdf" } },
  home_improvement: {
    ownerApplies: true, ownerOccupantOnly: true, fits: HOUSING, maxUnits: 6, why: "The home improvement exemption is for homes and buildings of up to six units that the owner lives in.",
    source: { label: "Cook County Assessor", url: "https://www.cookcountyassessoril.gov/home-improvement-exemption" },
  },
  ihdaccess: {
    ownerApplies: true, ownerOccupantOnly: true, fits: HOUSING, maxUnits: 2, why: "IHDA's down payment loans are for people buying a home to live in.",
    bar: (ctx) => isBuyer(ctx) ? undefined : { badge: "Buyers Only", why: "IHDA's down payment loans are for people buying a home." },
    source: { label: "Illinois Housing Development Authority", url: "https://www.ihdamortgage.org/program-directory" },
  },
  bnah: {
    ownerApplies: true, ownerOccupantOnly: true, fits: HOUSING, maxUnits: 4, why: "This grant is for people buying a newly built home to live in.",
    bar: (ctx) => isBuyer(ctx) ? undefined : { badge: "Buyers Only", why: "This grant is for people buying a newly built home." },
    source: { label: "City of Chicago Department of Housing", url: "https://www.chicago.gov/city/en/depts/doh/provdrs/homebuyers/svcs/building-neighborhoods-and-affordable-homes-program.html" },
  },
  city_lot: { ownerApplies: true, notCondo: true, fits: ALL, why: "", source: { label: "City of Chicago ChiBlockBuilder", url: "https://www.chicago.gov/city/en/sites/block-builder/home.html" } },
  workforce_solutions: {
    fits: BUSINESS, why: "This grant helps businesses train their workers.",
    bar: (ctx) => ctx.role && ["investor", "owner_primary"].includes(ctx.role) ? { badge: "Employers Only", why: "This grant goes to a business training its own workers." } : undefined,
    confirm: "The one thing to confirm: whether you will train workers here. The City pays back up to $250,000 of training costs, and you must be approved before training starts. Businesses in eligible TIF districts can apply all year.",
    source: { label: "City of Chicago Workforce Solutions", url: "https://www.chicago.gov/WorkforceSolutions" },
  },
  tax_debt_relief: {
    ownerApplies: true, ownerOccupantOnly: true, fits: HOUSING, maxUnits: 6, why: "This pilot helps people who already own and live in a home with overdue property taxes.",
    bar: (ctx) => ctx.transactionType === "purchasing" ? { badge: "Current Owners Only", why: "This pilot helps people who already own and live in a home with overdue property taxes. You told us you are buying." } : undefined,
    source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/sites/property-tax-debt-relief-program/home.html" },
  },
  voucher_tax_savings: {
    ownerApplies: true, fits: HOUSING, why: "These tax savings are for owners who rent homes to Housing Choice Voucher (Section 8) holders.",
    bar: (ctx) => ctx.role === "owner_primary" && (ctx.isCondo || ctx.unitCount === 1 || ["Detached House", "Townhouse"].includes(ctx.projectType ?? ""))
      ? { badge: "Rentals Only", why: "These tax savings are for owners who rent to Housing Choice Voucher (Section 8) holders. You told us you will live here, and it is a single home." } : undefined,
    source: { label: "Chicago Housing Authority", url: "https://www.thecha.org/become-cha-property-owner/benefits-renting-hcv-participants/hcv-tax-savings-program" },
  },
  cic_north_lawndale: { ownerApplies: true, fits: RENTAL, minUnits: 5, why: "This loan is for buying and fixing apartment buildings.", source: { label: "Community Investment Corporation", url: "https://www.cicchicago.com/4351-2/" } },
  cic_woodlawn: {
    ownerApplies: true, fits: HOUSING, minUnits: 2, why: "This loan is for building or fixing rental buildings, or two- to four-unit buildings for resale.",
    bar: (ctx) => ctx.role === "owner_primary" ? { badge: "Developers Only", why: "This is a construction loan for developers, not for someone buying a home to live in." } : undefined,
    source: { label: "Community Investment Corporation", url: "https://www.cicchicago.com/woodlawn-construction-loan-fund/" },
  },
  cook_class_7d: { ownerApplies: true, fits: ["mixed", "commercial"], why: "Class 7d is for grocery stores in food deserts.", bar: onlyUse(GROCERY, "Class 7d is for grocery stores in food deserts."), source: { label: "Cook County Assessor", url: "https://www.cookcountyassessoril.gov/form-document/class-7d-eligibility-application" } },
  grocery_initiative: { fits: ["mixed", "commercial"], why: "These state grants are for grocery stores.", bar: onlyUse(GROCERY, "These state grants are for grocery stores."), source: { label: "Illinois DCEO", url: "https://dceo.illinois.gov/illinois-grocery-initiative.html" } },
  somercor_dpap: {
    onlyFor: { entity: "for_profit", why: "This grant goes with an SBA 504 loan, and the SBA lends only to businesses that operate for profit." },
    ownerApplies: true, fits: ["mixed", "commercial", "industrial"], why: "This grant helps a business buy the commercial building it operates from.",
    bar: (ctx) => ctx.role && ["investor", "owner_primary"].includes(ctx.role)
      ? { badge: "Business Owners Only", why: "This grant helps a business buy the building it operates from. You told us you are not running the business here." }
      : isBuyer(ctx) ? undefined : { badge: "Buyers Only", why: "This grant helps a business buy its first building." },
    confirm: "The one thing to confirm: this must be your business's first commercial building and first SBA 504 loan, and the business must have operated for at least two years. If so, the grant is 5% of eligible project costs, up to $25,000.",
    source: { label: "SomerCor", url: "https://somercor.com/dpap/" },
  },
  disabled_access_credit: {
    onlyFor: { entity: "for_profit", why: "This credit lowers a business's income tax, which nonprofits generally do not owe." },
    fits: ["mixed", "commercial", "industrial"], why: "This federal credit is for small businesses that make their space accessible.",
    bar: (ctx) => ctx.role && ["investor", "owner_primary"].includes(ctx.role) ? { badge: "Business Owners Only", why: "This federal credit is for the small business that makes its own space accessible." } : undefined,
    confirm: "The one thing to confirm: business size. It must have had $1 million or less in receipts, or 30 or fewer full-time employees, last year. If so, half of accessibility costs between $250 and $10,250 comes back as a credit, up to $5,000 a year. Barrier removal counts only in buildings first used by November 5, 1990.",
    source: { label: "IRS Form 8826", url: "https://www.irs.gov/newsroom/tax-benefits-for-businesses-that-accommodate-people-with-disabilities" },
  },
  cook_class_s: { ownerApplies: true, fits: RENTAL, why: "Class S is for apartment buildings with a federal Section 8 contract.", source: ASSESSOR },
  cook_class_2_sro: {
    ownerApplies: true, fits: RENTAL, why: "Class 2 SRO is for single-room occupancy buildings.",
    bar: (ctx) => ctx.projectType === "Single-Room Occupancy (SRO)" ? undefined : { badge: "Not for This Use", why: `Class 2 SRO is for single-room occupancy buildings.${ctx.projectType ? ` You chose ${ctx.projectType}.` : ""}` },
    confirm: "The one thing to confirm: rents. At least 90% of the units must be single rooms, a third must rent at or below 80% of HUD's fair rent for a single room, and none may rent above it.",
    source: ASSESSOR,
  },
  illinois_shines: {
    ownerApplies: true, notCondo: true, fits: ALL, why: "",
    confirm: "The one thing to confirm: whether you will put solar panels here. If so, the state program pays for the clean power they make, through an approved installer. There can be a waiting list once a year's budget fills.",
    source: { label: "Illinois Shines", url: "https://illinoisshines.com/" },
  },
  federal_geothermal: {
    ownerApplies: true, notCondo: true, fits: ALL, why: "",
    bar: (ctx) => ctx.role === "owner_primary" ? { badge: "Not for Your Own Home", why: "The federal credit for energy systems at a home you live in ended after 2025. The one that remains is for business and rental property." } : undefined,
    confirm: "The one thing to confirm: whether you will install a geothermal heat pump or solar here. Geothermal keeps a federal credit if construction starts before 2035. Solar that had not started construction by July 4, 2026 must be running by the end of 2027.",
    source: { label: "U.S. Department of Energy", url: "https://www.energy.gov/hgeo/geothermal/tax-credits-incentives-and-technical-assistance-geothermal-heat-pumps" },
  },
  lead_line: {
    notCondo: true, fits: ["home", "commercial"], why: "This help is for houses, two-flats and licensed daycares.",
    // A daycare that rents can still get it, if the building owner agrees.
    bar: (ctx) => ctx.projectType === "Day Care Center" ? undefined : isTenant(ctx) ? { badge: "Owner Has to Apply", why: TENANT_NOTE }
      : propertyKind(ctx)?.kind !== "commercial" ? undefined : { badge: "Not for This Use", why: `This help is for houses, two-flats and licensed daycares. You chose ${ctx.projectType}.` },
    maxUnits: 2, source: { label: "Lead Safe Chicago", url: "https://www.leadsafechicago.org/lead-service-line-replacement" },
  },
  // Rules for organizations. The checks for who may use the building come first, as always.
  iaca_gos: { onlyFor: ARTS_GROUPS, fits: ALL, why: "", source: { label: "Illinois Arts Council", url: "https://arts.illinois.gov/granting-opportunities/grants-programs/general-operating-support.html" } },
  idhs_homeless_youth: { onlyFor: { entity: "nonprofit", why: "The State gives these grants to not-for-profit agencies, public schools and local governments." }, fits: ALL, why: "", source: { label: "Illinois grant catalog, CSFA 711", url: "https://omb.illinois.gov/public/gata/csfa/Program.aspx?csfa=711" } },
  idhs_esg: { onlyFor: { entity: "nonprofit", why: "The State gives these grants to nonprofits and government agencies." }, fits: ALL, why: "", source: { label: "Illinois grant catalog, CSFA 496", url: "https://omb.illinois.gov/public/gata/csfa/Program.aspx?CSFA=496" } },
  nonprofit_tax_exemption: {
    ownerApplies: true, notCondo: true, fits: ALL, why: "",
    onlyFor: { entity: "nonprofit", why: "This exemption is for property owned by charities, schools and religious groups." },
    bar: (ctx) => ctx.entityType === "nonprofit" ? undefined
      : propertyKind(ctx)?.kind === "civic" && ctx.projectType && ctx.role !== "owner_primary" ? undefined
      : { badge: "Nonprofits Only", why: "This exemption is for property owned by charities, schools and religious groups. If yours is a nonprofit, add that under Project Context." },
    confirm: "The one thing to confirm: whether the nonprofit will own the property and use it only for its charitable, school or religious purpose, not rent it out for profit. If so, it can pay no property tax. IRS nonprofit status alone is not enough. Apply through the Cook County Board of Review.",
    source: { label: "Cook County Board of Review", url: "https://www.cookcountyboardofreview.com/rules/exemption-policies" },
  },
  rrif: { ...STATION_LOANS, why: "These federal loans are for large developments near a railroad station.", unitsNote: "These federal loans are for large developments near a railroad station. We screen out buildings under 20 units because the loan is rarely practical at that size.",
    source: { label: "49 U.S.C. 22402", url: "https://www.law.cornell.edu/uscode/text/49/22402" } },
  tifia: { ...STATION_LOANS, why: "These federal loans are for projects of $10 million or more near a rail station.", unitsNote: "These federal loans are for projects of $10 million or more near a rail station. We screen out buildings under 20 units because they rarely reach that cost.",
    source: { label: "23 U.S.C. 601", url: "https://www.law.cornell.edu/uscode/text/23/601" } },
  liri: { fits: ["industrial"], why: "This free help is for industrial businesses.",
    source: { label: "City of Chicago LIRI", url: "https://www.chicago.gov/city/en/depts/dcd/supp_info/local_industrialretentioninitiativeliricouncils.html" } },
  neighborhood_business_network: { fits: BUSINESS, why: "This free help is for people starting or running a business.",
    bar: (ctx) => ctx.role && ["investor", "owner_primary"].includes(ctx.role) ? { badge: "Business Owners Only", why: "This free help is for people starting or running a business." } : undefined,
    source: { label: "City of Chicago BACP", url: "https://www.chicago.gov/NBDC" } },
  shared_sidewalk: { ownerApplies: true, notCondo: true, fits: ALL, why: "", source: { label: "City of Chicago", url: "https://www.chicago.gov/city/en/depts/cdot/provdrs/street/svcs/shared_cost_sidewalkprogram.html" } },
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
    // A gas station or factory class still matters after a use is chosen, for cleanup programs.
    propertyClass: (ctx.projectCategory || ctx.projectType) && !LIKELY_CONTAMINATED.has(countyClass(ctx)) ? null : ctx.propertyClass ?? null,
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
  if (rule.ownerApplies && isTenant(ctx)) {
    return { state: 3, badge: "Owner Has to Apply", note: `Not applicable. ${rule.why ? `${rule.why} ` : ""}${TENANT_NOTE}` };
  }
  if (rule.onlyFor && isEntityType(ctx.entityType) && ctx.entityType !== rule.onlyFor.entity) {
    return { state: 3, badge: rule.onlyFor.entity === "nonprofit" ? "Nonprofits Only" : "For-Profits Only",
      note: `Not applicable. ${rule.onlyFor.why} You told us yours is ${ctx.entityType === "nonprofit" ? "a nonprofit" : "for-profit"}.` };
  }
  if (rule.notCondo && ctx.isCondo) {
    return { state: 3, badge: "Not for Condo Unit", note: "Not applicable. This is for work on a whole building or lot, which one condo unit cannot apply for." };
  }
  const found = propertyKind(ctx);
  if (found && !rule.fits.includes(found.kind) && !(rule.nonprofitAnyUse && ctx.entityType === "nonprofit")) {
    const basis = found.from === "use"
      ? `You chose ${ctx.projectType || ctx.projectCategory}.`
      : `The county classes this as ${KIND_LABEL[found.kind]}. Pick a different planned use if that will change.`;
    return { state: 3, badge: "Not for This Use", note: `Not applicable. ${rule.why} ${basis}` };
  }
  if (rule.notUses && ctx.projectType && rule.notUses.uses.includes(ctx.projectType)) {
    return { state: 3, badge: "Not for This Use", note: `Not applicable. ${rule.notUses.why} You chose ${ctx.projectType}.` };
  }
  const bar = rule.bar?.(ctx);
  if (bar && bar.state !== 1) return { state: 3, badge: bar.badge, note: `Not applicable. ${bar.why}` };
  // A chosen two-flat or house already says how many homes there are.
  const units = ctx.unitCount ?? ((key === "multifamily_energy" || rule.maxUnits) && HOMES.includes(ctx.projectType ?? "") ? (ctx.projectType === "Two-Flat" ? 2 : 1) : null);
  if (rule.maxUnits && !ctx.isCondo && units != null && units > rule.maxUnits && found?.kind !== "commercial") {
    return { state: 3, badge: `Up to ${rule.maxUnits} Units`, note: `Not applicable. ${rule.why} The limit is ${rule.maxUnits} units. This property has ${units}.` };
  }
  // A unit minimum only says something about housing; a storefront's "0 units" is not a failure.
  if (rule.minUnits && !ctx.isCondo && units != null && Number.isFinite(units) && units > 0 &&
      units < rule.minUnits && (found?.kind === "apartments" || rule.fits === RENTAL || rule.fits === HOUSING)) {
    return {
      state: 3, badge: `Needs ${rule.minUnits}+ Units`,
      note: `Not applicable. ${rule.unitsNote ?? `${rule.why} The minimum is ${rule.minUnits} units.`} This property has ${units}.`,
    };
  }
  return bar ? { state: 1, badge: bar.badge, note: bar.why } : undefined;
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
