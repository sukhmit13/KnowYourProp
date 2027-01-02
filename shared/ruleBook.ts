import { STATE_FACTOR_PAGE } from "./buyerTax";
import { APPEAL_FORMS, OFFICE_RULES } from "./appealFiling";
import { STATE_FEE_LAW_URL } from "./rentalRules";

/**
 * Every rule the site states that was typed in by hand, where it came from, and when it was last checked.
 * server/ruleWatch.ts reads the City Clerk's records every day and flags anything newer than these dates.
 * A flag never changes a rule. Someone reads the ordinance, fixes the rule if needed, and moves `checked` forward.
 * Rules the site reads live (the City zoning map, loan limits, IHDA and TaxSmart lists) refresh themselves and are not here.
 */
export interface SiteRule {
  id: string;
  name: string;
  /** Municipal Code sections, chapters or titles the rule rests on. Empty for a rule the City does not set. */
  sections: string[];
  source: string;
  checked: string;
  /** The rule covers most of its chapter, so a change to the chapter as a whole is worth telling readers about. */
  wholeChapter?: boolean;
  /** For rules outside the Municipal Code, which the Clerk's records cannot flag. */
  recheckBy?: string;
}

const matter = (id: string) => `https://chicityclerkelms.chicago.gov/Matter/?matterId=${id}`;
const CODE = "https://codelibrary.amlegal.com/codes/chicago/latest/chicagozoning_il/0-0-0-48750";
/** The City's page on who can register a home for stays under 30 nights. Section 4-14-060(d) to (f) says the same, and 4-6-300 repeats it for vacation rentals. */
export const SHORT_STAY_RULES_URL = "https://www.chicago.gov/city/en/sites/chicago-business-licensing/home/sharedhousingregistrationcommoneligibilitycriteria.html";
export const SHORT_STAY_LIMITS: Array<{ building: string; limit: string }> = [
  { building: "House, one home", limit: "Only by someone who lives there. An owner who lives elsewhere can't list it." },
  { building: "2 to 4 homes", limit: "Only the host's own home, and only one home in the building." },
  { building: "5 or more homes", limit: "The host can live elsewhere. No more than six homes or a quarter of the building, whichever is fewer." },
];
/** What a host can list where the live-there rule applies: 4-14-010 (definitions), 4-14-050(b), (e), (h), (j), (k) and 4-14-060(a), (d), (e). */
export const SHORT_STAY_OPTIONS: Array<{ name: string; answer: string }> = [
  { name: "Rooms in the home you live in", answer: "Yes, one or more rooms, all year. Up to six bedrooms in the home, and two adults to a bedroom." },
  { name: "The whole home while you're away", answer: "Yes. You have to live there day to day at least 245 days of the calendar year, which leaves up to about 120 away." },
  { name: "A coach house or added unit", answer: "No. The City bars any coach house established after May 1, 2021, and any unit added inside the building under its additional-unit rules." },
  { name: "The front home while you live in the coach house", answer: "No. The home you list has to be the one you live in." },
  { name: "Rooms to separate guests on the same nights", answer: "No. The City allows one booking at a time for the home, and at least two nights each." },
];
export const SHORT_STAY_ADJUSTMENT_URL = "https://www.chicago.gov/content/dam/city/depts/bacp/Small%20Business%20Center/caapplicationv202604.pdf";
/** The only ways around the live-there rule for a house or a building with 2 to 4 homes (4-14-060(d), (e) and 4-14-100). */
export const SHORT_STAY_EXCEPTIONS: Array<{ name: string; when: string }> = [
  { name: "Active military duty", when: "The host is away on active duty and has named someone to live in the home and manage it." },
  { name: "Licensed by June 22, 2016", when: "The home already had a City license that day as a vacation rental its owner didn't live in." },
  { name: "The City approves an adjustment", when: "Only if the rule puts an extraordinary burden on the applicant because of unique or unusual circumstances, and the neighbors wouldn't be harmed. The applicant has to prove it, show that neighbors support it and pay a $360 fee. The City also asks the alderperson, and decides within 60 days. Buying a home as an investment isn't one of the reasons the code lists." },
];
/** Section 5-12-080(d) returns the deposit; 5-12-020 leaves out owner-occupied buildings with six or fewer homes. */
export const DEPOSIT_RULE_URL = "https://www.chicago.gov/content/dam/city/depts/doh/RLTO/RLTO%20Summary_2023_EN_FINAL.pdf";
/** Every amendment passed since May 22, 2024 was gone through by title on this day, and those that could touch a rule were read. */
const FULL_CHECK = "2026-12-28";

export const SITE_RULES: SiteRule[] = [
  { id: "uses-r", name: "Uses allowed in R districts", sections: ["17-2-0207", "17-9-0111"], source: CODE, checked: FULL_CHECK },
  { id: "uses-bc", name: "Uses allowed in B and C districts", sections: ["17-3-0207", "17-3-0309", "17-9-0112", "17-9-0129", "17-9-0109"], source: CODE, checked: FULL_CHECK },
  { id: "uses-d", name: "Uses allowed downtown", sections: ["17-4-0207", "17-9-0129"], source: CODE, checked: FULL_CHECK },
  { id: "uses-m", name: "Uses allowed in M districts", sections: ["17-5-0207", "17-9-0129"], source: CODE, checked: FULL_CHECK },
  { id: "limits-r", name: "Floor area and lot area per home, R districts", sections: ["17-2-0303", "17-2-0304", "17-2-0105"], source: CODE, checked: FULL_CHECK },
  { id: "limits-bc", name: "Floor area and lot area per home, B and C districts", sections: ["17-3-0402", "17-3-0403"], source: CODE, checked: FULL_CHECK },
  { id: "limits-d", name: "Floor area and lot area per home, downtown", sections: ["17-4-0404", "17-4-0405"], source: CODE, checked: FULL_CHECK },
  { id: "limits-m", name: "Floor area, M and T districts", sections: ["17-5-0404", "17-6-0304"], source: CODE, checked: FULL_CHECK },
  { id: "heights", name: "Building heights", sections: ["17-2-0311", "17-3-0408"], source: CODE, checked: FULL_CHECK },
  { id: "setbacks", name: "Side, rear and height limits for additions", sections: ["17-2-0306", "17-2-0309", "17-2-0311", "17-13-1003", "17-15-0403"], source: CODE, checked: FULL_CHECK },
  { id: "buyer-tax", name: "State tax factor and homeowner exemption amount", sections: [], source: STATE_FACTOR_PAGE, checked: "2027-01-02", recheckBy: "2027-08-01" },
  { id: "two-flat", name: "Two-flat on a smaller RS-3 lot", sections: ["17-2-0303"], source: matter("0DD5E942-F3B0-EF11-B8E9-001DD809D24B"), checked: FULL_CHECK },
  { id: "new-house-transit", name: "New houses near transit in Community Preservation Areas", sections: ["17-2-0303", "17-3-0307"], source: matter("A1F5315A-23F4-ED11-A7C6-001DD806ACE0"), checked: FULL_CHECK },
  { id: "parking", name: "Less parking near transit", sections: ["17-10-0102", "17-3-0308", "17-4-0301"], source: matter("06383958-E5EE-EF11-BE20-001DD83045C9"), checked: FULL_CHECK },
  { id: "transit-units", name: "More units and floor area near transit, with City Council approval", sections: ["17-3-0402", "17-3-0403", "17-4-0404", "17-4-0405", "17-3-0308", "17-4-0301"], source: matter("A1F5315A-23F4-ED11-A7C6-001DD806ACE0"), checked: FULL_CHECK },
  { id: "grandfathered", name: "How long a use can stop before it loses its right to stay", sections: ["17-15-0106", "17-15-0302", "17-15-0303", "17-15-0304", "17-13-1003"], source: "https://codelibrary.amlegal.com/codes/chicago/latest/chicagozoning_il/0-0-0-52186", checked: FULL_CHECK },
  { id: "aro", name: "Affordable Requirements Ordinance", sections: ["2-44-080", "2-44-085"], source: matter("DC9684FE-E10D-ED11-82E3-001DD80693B4"), checked: FULL_CHECK },
  { id: "adu", name: "Coach houses and garden units", sections: ["17-7-0570", "17-7-0574", "17-9-0201-F"], source: matter("DC280955-64F2-F011-8406-001DD8080B41"), checked: FULL_CHECK },
  // The City's code as published through September 29, 2026 was read for this one.
  { id: "rent-city", name: "City rules for landlords and tenants", sections: ["5-12-020", "5-12-080", "5-12-095", "5-12-100", "5-12-130"], source: DEPOSIT_RULE_URL, checked: "2027-01-01", wholeChapter: true },
  // State laws usually start on January 1 or July 1, so these are read again just before each.
  { id: "rent-state", name: "State limits on rental fees and the Safer Homes summary", sections: [], source: STATE_FEE_LAW_URL, checked: "2027-01-01", recheckBy: "2027-06-15" },
  { id: "short-stay-tax", name: "City tax on short-term stays", sections: ["3-24-030"], source: matter("058C99B4-9803-F211-B017-001DD803894A"), checked: "2027-01-01" },
  { id: "short-stay-host", name: "Who can list a home for stays under 30 nights", sections: ["4-14-010", "4-14-050", "4-14-060", "4-14-100", "4-6-300"], source: SHORT_STAY_RULES_URL, checked: "2026-12-29" },
  { id: "block-606", name: "Predominance of the Block (606) District", sections: ["17-7-0590", "17-7-0591", "17-7-0593"], source: matter("63478CF8-E10D-ED11-82E3-001DD80693B4"), checked: FULL_CHECK },
  { id: "pilsen", name: "Pilsen Multi-Unit Preservation District", sections: ["17-7-0580"], source: matter("FADA7C04-E20D-ED11-82E3-001DD80693B4"), checked: FULL_CHECK },
  { id: "hearing-default", name: "Reopening a building case decided without the owner", sections: ["2-14-078", "2-14-108"], source: "https://codelibrary.amlegal.com/codes/chicago/latest/overview", checked: "2026-09-29" },
  { id: "demolition-fee", name: "Demolition fee and tenants' right to buy", sections: ["2-44-135", "5-11"], source: matter("C3F5E354-5F44-EF11-8409-001DD8306DF0"), checked: FULL_CHECK },
  { id: "milwaukee", name: "Milwaukee Avenue Special Character Overlay", sections: ["17-7-1500", "17-7-1506"], source: matter("2DB03E0C-6C80-F111-AB0E-001DD80216AA"), checked: FULL_CHECK },
  { id: "tod-streets", name: "Transit-Oriented Development (TOD) streets", sections: ["17-3-0600", "17-3-0602", "17-3-0603", "17-3-0604"], source: matter("275AD0C6-BE53-F111-BEC6-001DD8033B18"), checked: FULL_CHECK },
  { id: "pedestrian", name: "Pedestrian Street rules", sections: ["17-3-0504"], source: CODE, checked: FULL_CHECK },
  { id: "rezoning-time", name: "How long a Type 1 rezoning or a variance lasts", sections: ["17-13-0311", "17-13-1106"], source: CODE, checked: FULL_CHECK },
  { id: "demolition-delay", name: "90-day hold on demolishing surveyed buildings", sections: ["14A-4-407"], source: "https://www.chicago.gov/city/en/depts/dcd/supp_info/demolition_delay.html", checked: FULL_CHECK },
  { id: "unit-certificate", name: "Zoning certificate stating the legal number of units", sections: ["3-33-045", "17-13-1003"], source: "https://codelibrary.amlegal.com/codes/chicago/latest/chicago_il/0-0-0-2620984", checked: FULL_CHECK },
  { id: "transfer-tax", name: "City transfer tax", sections: ["3-33"], source: "https://codelibrary.amlegal.com/codes/chicago/latest/chicago_il/0-0-0-2620984", checked: "2026-12-29" },
  { id: "unit-mismatch", name: "How often a sale's unit count differs from the County's", sections: [], source: "https://data.illinois.gov/d/it54-y4c6", checked: "2026-12-28", recheckBy: "2028-01-15" },
  { id: "flood-disclosure", name: "Flooding questions sellers and landlords must answer", sections: [], source: "https://www.ilga.gov/legislation/ilcs/documents/076507050K25.htm", checked: "2026-12-28", recheckBy: "2027-09-01" },
  { id: "lien-age", name: "How long judgments and federal tax liens last", sections: [], source: "https://www.irs.gov/pub/irs-pdf/p1468.pdf", checked: "2026-12-25", recheckBy: "2027-07-01" },
  { id: "oz-dates", name: "Opportunity Zone dates", sections: [], source: "https://dceo.illinois.gov/oppzn.html", checked: "2026-12-25", recheckBy: "2027-01-15" },
  { id: "tax-sale", name: "Tax sale steps and time to pay", sections: [], source: "https://www.cookcountyclerkil.gov/property-taxes", checked: "2026-12-28", recheckBy: "2027-07-01" },
  { id: "tax-appeal", name: "Tax appeal forms, deadlines and years", sections: [], source: "https://www.cookcountyassessoril.gov/appeals", checked: "2026-12-27", recheckBy: "2027-03-01" },
  ...OFFICE_RULES.map((r) => ({ id: `appeal-rules-${r.office === "Assessor" ? "assessor" : "board"}`, name: `${r.office} appeal rules`, sections: [], source: r.source, checked: r.checked, recheckBy: r.recheckBy })),
  ...APPEAL_FORMS.map((f) => ({ id: `appeal-form-${f.id}`, name: `Blank form: ${f.name}`, sections: [], source: f.page, checked: f.checked, recheckBy: f.recheckBy })),
  { id: "senior-freeze", name: "Senior freeze income limit and who can get exemptions", sections: [], source: "https://www.cookcountyassessoril.gov/senior-freeze-exemption", checked: "2026-12-28", recheckBy: "2027-12-15" },
  { id: "incentives", name: "Incentive rules and deadlines", sections: [], source: "https://www.chicago.gov/city/en/depts/dcd.html", checked: "2026-12-25", recheckBy: "2027-02-17" },
  { id: "permits", name: "Which work needs a permit", sections: ["14A-4-402", "14A-4-403", "14A-4-404"], source: "https://www.chicago.gov/permit", checked: "2026-12-28" },
];

export interface CodeChange {
  record: string; matterId: string; title: string;
  /** null while City Council has not voted. */
  passed: string | null;
  introduced: string;
}

/** "17-3-0402-B" as its parts, so a chapter covers its sections and "17-3-04" never matches "17-3-0402". */
const parts = (ref: string) => ref.toUpperCase().split(/[-.]/);
const covers = (a: string[], b: string[]) => a.every((part, i) => b[i] === part);
const overlap = (a: string, b: string) => covers(parts(a), parts(b)) || covers(parts(b), parts(a));

/**
 * The code sections a record's title names. A chapter or title number counts only when nothing narrower in it is named,
 * unless the title says it also changes "various sections".
 */
export function sectionsNamed(title: string): string[] {
  const found = (title.match(/\b\d{1,2}[A-Z]?-\d{1,2}(?:-\d{2,4}(?:\.\d+)?)?(?:-?[A-Z](?:\.\d+)?)?\b/g) ?? [])
    // "Map No. 11-H" is not a section, and the Clerk writes "17-9-0109A" as well as "17-9-0109-A".
    .filter((ref) => !/^\d+-[A-Z]$/.test(ref)).map((ref) => ref.replace(/(-\d{4})([A-Z])/, "$1-$2"));
  const wide = (title.match(/\bTitles? ([\dA-Z, and&]+)/gi) ?? []).flatMap((run) => run.match(/\b\d{1,2}[A-Z]?\b/g) ?? []);
  const all = Array.from(new Set([...found, ...wide]));
  if (/various (code )?(sections|provisions)|other sections/i.test(title)) return all;
  return all.filter((ref) => !all.some((other) => other !== ref && covers(parts(ref), parts(other))));
}

/** 17-3-0500 is the heading over 17-3-0501 to 17-3-0599. */
const heading = (ref: string) => /^\d+[A-Z]?-\d+-\d\d00$/.test(ref) ? ref.slice(0, -2) : null;
export const touches = (ref: string, section: string) =>
  overlap(ref, section) || (!!heading(ref) && section.startsWith(heading(ref)!)) || (!!heading(section) && ref.startsWith(heading(section)!));

export interface RuleFlag { rule: SiteRule; newer: (CodeChange & { broad: boolean })[]; pending: CodeChange[]; overdue: boolean }

/** What each rule needs: passed changes newer than its last check, changes still waiting for a vote, or a date gone by. */
export function flagRules(changes: CodeChange[], today: string, rules = SITE_RULES): RuleFlag[] {
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  return rules.map((rule) => {
    const hits = changes.map((change) => ({ change, named: sectionsNamed(change.title).filter((ref) => rule.sections.some((s) => touches(ref, s))) })).filter((h) => h.named.length);
    return {
      rule, overdue: !!rule.recheckBy && today >= rule.recheckBy,
      newer: hits.filter((h) => h.change.passed && h.change.passed > rule.checked).map((h) => ({ ...h.change, broad: h.named.every((ref) => parts(ref).length < (rule.wholeChapter ? 2 : 3)) })),
      // Proposals sit in committee for years, so only the past year's are worth a look.
      pending: hits.filter((h) => !h.change.passed && h.change.introduced > yearAgo && h.named.some((ref) => ref.includes("-"))).map((h) => h.change),
    };
  });
}

/** Passed zoning and building changes whose titles name no section above. A title can leave out what the text changes, so these still need a look. */
export const alsoPassed = (changes: CodeChange[], since = FULL_CHECK, rules = SITE_RULES) => changes.filter((change) => {
  const named = sectionsNamed(change.title);
  return !!change.passed && change.passed > since && named.some((ref) => /^(17|14A|14R|2-44|3-33|3-24|5-11|5-12|5-14)(-|$)/.test(ref))
    && !named.some((ref) => rules.some((rule) => rule.sections.some((s) => touches(ref, s))));
});

/** Changes a reader should be told about: they name the very section a rule here rests on. A whole-title cleanup is for the owner only. */
export const readerFlags = (flags: RuleFlag[]) => flags.flatMap(({ rule, newer }) =>
  newer.filter((c) => !c.broad).map((c) => ({ rule: rule.id, name: rule.name, record: c.record, passed: c.passed!, url: matter(c.matterId) })));
export type ReaderFlag = ReturnType<typeof readerFlags>[number];
export const matterUrl = matter;
