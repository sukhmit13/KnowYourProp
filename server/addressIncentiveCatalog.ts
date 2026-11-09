import type { CheckResult } from "./incentivesChecker";

export interface AddressIncentive {
  key: string;
  name: string;
  scope: "ssa" | "ccsa" | "multifamily";
  ssa?: number;
  commercialOnly?: boolean;
  artOnly?: boolean;
  benefit: string;
  requirements: string[];
  learnMoreUrl: string;
  additionalLinks?: CheckResult["additionalLinks"];
}

const westTown = "https://www.westtownchamber.org/programs-applications";
const westForm = "https://www.cognitoforms.com/WestTownChamberOfCommerce1/";
const lakeview = "https://www.lakeviewssa27.com/rebates";
const lakeForm = "https://www.cognitoforms.com/LakeviewRoscoeVillage1/";
const east = "https://lakevieweast.com/facade-program/";
const eastApplication = "https://lakevieweast.com/wp-content/uploads/2026/01/2026-Facade-Application-Form.pdf";
const westConditions = [
  "Property must be within SSA #29; a West Town neighborhood name alone does not qualify.",
  "Owner occupancy or the property owner's written consent is required. Confirm approval before starting work; completed work may be ineligible.",
  "Published applications do not establish remaining funds. Confirm the current allocation and approval requirements with the Chamber.",
];

/** Official program pages and linked guidelines reviewed November 9, 2026.
 * Amounts describe published benefits, never an award or a funding reservation.
 */
export const addressIncentiveCatalog: AddressIncentive[] = [
  {
    key: "west_town_facade", name: "West Town SSA #29 — Façade Rebate",
    scope: "ssa", ssa: 29,
    benefit: "Reimbursement of 50% of approved exterior improvement costs, up to $15,000.",
    requirements: [...westConditions,
      "At least $500 in improvements and three estimates. Standard maximum: $15,000 per address within five years.",
      "Qualifying work includes storefront windows/doors, signs, awnings and tuckpointing; not interior work, roofs, new construction or routine maintenance.",
      "The same improvement cannot also receive funding from another grant; separate projects may be considered separately.",
    ], learnMoreUrl: westTown,
    additionalLinks: [{ label: "Façade application", href: westForm + "FacadeRebateProgram" }],
  },
  {
    key: "west_town_lighting", name: "West Town SSA #29 — Lighting Rebate",
    scope: "ssa", ssa: 29,
    benefit: "Reimbursement of 75% of approved exterior lighting costs, up to $10,000.",
    requirements: [...westConditions,
      "At least $500 in lighting work and three estimates; maximum $10,000 per address within five years.",
      "Lighting must improve the public way; interior-only, temporary, routine-maintenance and non-public-facing work do not qualify.",
      "Do not fund the same lighting improvement through multiple grant programs.",
    ], learnMoreUrl: westTown,
    additionalLinks: [{ label: "Lighting application / guidelines", href: "https://www.westtownchamber.org/_files/ugd/de9a4a_7d4c36e606a644ab923fee1a7496ccbf.pdf" }],
  },
  {
    key: "west_town_security", name: "West Town SSA #29 — Security Rebate",
    scope: "ssa", ssa: 29,
    benefit: "Reimbursement of 75% of approved security costs, up to $3,000.",
    requirements: [...westConditions,
      "Property owners, businesses and residents may apply for qualifying cameras, alarms, secure entry, windows and related improvements.",
      "Camera projects require a public-way-facing camera of at least 1080p. Equipment must remain for at least three years.",
      "Projects completed before approval are ineligible.",
    ], learnMoreUrl: westTown,
    additionalLinks: [{ label: "Security application", href: westForm + "SecurityRebateProgram" }],
  },
  {
    key: "west_town_graffiti", name: "West Town SSA #29 — Graffiti Rebate",
    scope: "ssa", ssa: 29,
    benefit: "Rebates up to $500 for approved graffiti removal, repair or prevention.",
    requirements: [...westConditions, "A specific qualifying graffiti project is required; this is not general renovation or purchase assistance."],
    learnMoreUrl: westTown,
    additionalLinks: [{ label: "Graffiti application", href: westForm + "GraffitiAbatementRebateProgram" }],
  },
  {
    key: "west_town_public_art", name: "West Town SSA #29 — Public Art Grant",
    scope: "ssa", ssa: 29, artOnly: true,
    benefit: "Approved public art projects may receive up to 100% of approved costs; no guaranteed award.",
    requirements: [...westConditions, "A public-facing art proposal and Chamber approval are required. Ordinary building rehabilitation does not establish public-art eligibility."],
    learnMoreUrl: westTown,
    additionalLinks: [{ label: "Public art application", href: westForm + "PublicArtGrantProgram" }],
  },
  {
    key: "lakeview_27_facade", name: "Lakeview SSA #27 — Façade Rebate",
    scope: "ssa", ssa: 27, commercialOnly: true,
    benefit: "Reimbursement of 50% of eligible façade costs, up to $7,500.",
    requirements: [
      "Property must be in SSA #27. Confirm a qualifying commercial-corridor façade project and the current allocation.",
      "Apply and obtain approval before any construction begins.",
      "Eligible work may include permanent signage, awnings, accessibility, windows, doors and masonry.",
    ], learnMoreUrl: lakeview,
    additionalLinks: [{ label: "Façade application", href: lakeForm + "SSA27FacadeRebateProgramGuidelinesApplication" }],
  },
  {
    key: "lakeview_27_security", name: "Lakeview SSA #27 — Security Rebate",
    scope: "ssa", ssa: 27,
    benefit: "Reimbursement of 50% of eligible security costs, up to $2,500 per project.",
    requirements: [
      "Property must be in SSA #27. Property owners and tenants may qualify.",
      "Qualifying work includes cameras, exterior lighting, secure windows and entries. Confirm application timing and remaining funds.",
    ], learnMoreUrl: lakeview,
    additionalLinks: [{ label: "Security application", href: lakeForm + "SSA27SecurityRebateProgramGuidelinesApplication" }],
  },
  ...[8, 17].map((ssa): AddressIncentive => ({
    key: `lakeview_${ssa}_facade`,
    name: `${ssa === 8 ? "Lakeview East" : "Wrigleyville"} SSA #${ssa} — Façade Incentive`,
    scope: "ssa", ssa, commercialOnly: true,
    benefit: "Façade reimbursement for qualifying street-level commercial/retail premises. Confirm the current award terms with the Chamber.",
    requirements: [
      `The address must be in SSA #${ssa} and have qualifying street-level commercial/retail space; apartments above a storefront do not by themselves disqualify the building.`,
      "Owners or tenants with written owner consent may apply. Obtain the construction approval letter before starting work.",
      "Published rules require completion within 180 days and the same calendar year, subject to available funding. Confirm whether the proposed schedule can qualify.",
      ...(ssa === 17 ? ["The linked SSA #17 brochure contains SSA #8 references; confirm district-specific terms rather than assuming a rebate amount."] : []),
    ], learnMoreUrl: east,
    additionalLinks: [{ label: "2026 façade application", href: eastApplication }],
  })),
  {
    key: "ccsa_storefront", name: "Commercial Corridor Storefront Activation (CCSA)",
    scope: "ccsa", commercialOnly: true,
    benefit: "Grants covering up to 75% of eligible commercial-space improvement costs in the City's designated corridors.",
    requirements: [
      "The searched location must intersect the City's official CCSA corridor polygon; a neighborhood or nearby-corridor match is insufficient.",
      "Requires ownership or owner permission, eligible business activity and good standing with Illinois and Chicago.",
      "Show funding for at least 25% of project costs. Previously completed work cannot be reimbursed.",
      "National chains/franchises and several business types are excluded. Bars, taverns and liquor stores generally require at least two years under the current owners; administrator review is required.",
      "The official page reviewed November 9, 2026 lists a November 20, 2026, 5 p.m. quarterly evaluation deadline. Confirm current intake on the program page; no later round is assumed.",
    ],
    learnMoreUrl: "https://www.chicago.gov/city/en/sites/storefront-activation/home.html",
    additionalLinks: [
      { label: "CCSA application", href: "https://cocdpd.submittable.com/submit/6c22d8c7-4140-4f40-9054-9cb98ebc5104/commercial-corridor-storefront-activation-grant" },
      { label: "Business eligibility", href: "https://www.chicago.gov/city/en/sites/storefront-activation/home/eligibility.html" },
      { label: "City corridor locator", href: "https://chicago.maps.arcgis.com/apps/instant/lookup/index.html?appid=32aecb8a390441478ab46c56ba3a9b15" },
    ],
  },
  {
    key: "multifamily_energy", name: "Peoples Gas / ComEd — Multifamily Energy Savings",
    scope: "multifamily",
    benefit: "Free assessments, selected no-cost energy-saving products and rebates for qualifying upgrades in multifamily buildings with three or more dwelling units.",
    requirements: [
      "This Chicago screening does not verify a utility account. Confirm participating utility service, building eligibility and the proposed equipment with the program.",
      "Income-eligible properties may qualify for more comprehensive retrofits; income eligibility has not been assumed.",
      "Not an unrestricted cash grant or purchase subsidy. A condo unit is not itself a three-unit building; coordinate common-area work with building management or the association.",
      "Assessment findings, equipment rules and available incentives determine what can actually be funded.",
    ],
    learnMoreUrl: "https://www.peoplesgasdelivery.com/savings/rebates-multifamily",
    additionalLinks: [{ label: "Request assessment / program portal", href: "https://www.multifamilyportal.com/" }],
  },
];
