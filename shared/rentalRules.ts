/**
 * Rules for renting a home in Chicago, each said once for the tenant and once for the landlord.
 * shared/ruleBook.ts holds the dates these were checked; server/ruleWatch.ts reads the City Clerk's records daily and flags a change.
 * State law isn't in the Clerk's records, so those rules carry a date to read them again.
 */
const clerk = (id: string) => `https://chicityclerkelms.chicago.gov/Matter/?matterId=${id}`;
export const STATE_FEE_LAW_URL = "https://www.ilga.gov/Documents/legislation/ilcs/documents/076507050K35.htm";
export const SAFER_HOMES_URL = "https://dhr.illinois.gov/safer-homes";
export const NOTICE_ORDINANCE_URL = clerk("39807FAB-299A-F011-B4CB-001DD802A35E");
export const CITY_RENT_RULES_URL = "https://www.chicago.gov/city/en/depts/doh/provdrs/landlords/svcs/residential-landlord-and-tenant-ordinance.html";
export const SHORT_STAY_TAX_URL = clerk("058C99B4-9803-F211-B017-001DD803894A");
export const APPLICATION_FEE_CAP = 50;

export interface RentalRule {
  key: string; rule: string; since?: string; tenant: string; landlord: string;
  source: { label: string; url: string };
  /** Rules that skip buildings of six or fewer homes where the owner lives. */
  ownerExempt: boolean;
}

const STATE = { label: "State law, 765 ILCS 705/35", url: STATE_FEE_LAW_URL };
const city = (section: string, url = CITY_RENT_RULES_URL) => ({ label: `City code ${section}`, url });
const NEW = "New for leases signed from January 1, 2027";

export const RENTAL_RULES: RentalRule[] = [
  { key: "first-page", rule: "Required Fees Go on Page One", since: NEW, ownerExempt: true, source: STATE,
    tenant: "You don't owe a required fee that isn't on the first page of the lease.",
    landlord: "List every required fee on the first page, one-time or monthly. Show them in the ad too, and say whether utilities are included." },
  { key: "application", rule: "Application Fee", since: NEW, ownerExempt: true, source: STATE,
    tenant: "$50 at most, background check included. You can be billed more only if an outside check cost more, with the receipt within 14 days.",
    landlord: "Charge $50 or less. To pass on a costlier outside check, pay for it first and send the bill and receipt within 14 days." },
  { key: "banned", rule: "Fees No Longer Allowed", since: NEW, ownerExempt: true, source: STATE,
    tenant: "No fee to renew or change a lease, ask for repairs, get after-hours or routine maintenance, do a move-in or move-out walk-through, or receive an eviction notice. No pest fee unless you helped cause it.",
    landlord: "Take these out of your lease. Renaming one doesn't make it legal, and a tenant can sue for the money plus legal fees. Move-in, late and pet fees are still allowed." },
  { key: "notice", rule: "Notice to Raise Rent, Not Renew or End a Lease", since: "Eviction part added April 15, 2026", ownerExempt: true, source: city("5-12-130(j)", NOTICE_ORDINANCE_URL),
    tenant: "30 days if you've lived there under 6 months, 60 days from 6 months to 3 years, and 120 days after 3 years. With late notice you can stay up to 60 days from the notice, or 120 after 3 years, on the same terms.",
    landlord: "Send it in writing by those dates. File for eviction before the extra time runs out and the tenant can use that to stop the case until it does. Cases over unpaid rent or a broken lease follow other rules." },
  { key: "deposit", rule: "Security Deposit", ownerExempt: true, source: city("5-12-080"),
    tenant: "Your deposit is due back within 45 days after you move out, less unpaid rent and damage.",
    landlord: "Keep it in a separate Illinois account and return it within 45 days. Miss that and you can owe twice the deposit, plus interest." },
  { key: "violations", rule: "Building Violations", ownerExempt: true, source: city("5-12-100"),
    tenant: "You should be told in writing, before you sign or renew, about City violations from the past 12 months and any open case.",
    landlord: "Give that list with the case numbers before every new lease and renewal." },
  { key: "foreclosure", rule: "Foreclosure", ownerExempt: true, source: city("5-12-095"),
    tenant: "You should be told in writing if the building goes into foreclosure. If you aren't, you can end the lease.",
    landlord: "Tell every tenant in writing within 7 days of being served." },
  { key: "safer-homes", rule: "Safer Homes Summary", since: "In effect since January 1, 2026", ownerExempt: false, source: { label: "State law, 765 ILCS 752", url: SAFER_HOMES_URL },
    tenant: "A written lease should open with the State's summary of your rights if you face domestic or sexual violence, such as changing locks or leaving early.",
    landlord: "Put the State's form at the front of every written lease and renewal, and have tenants sign it." },
];

/** Before City Council, not law. One that passes is dropped here and shows as a notice instead. */
export const RENTAL_PROPOSALS = [
  { record: "SO2026-0026554", name: "Protecting Renters Ordinance", url: clerk("1AED586B-D270-F111-AB0C-001DD808E0AF"),
    would: "Caps a deposit at one month's rent and an application fee at $20, and ends move-in fees." },
  { record: "SO2026-0027202", name: "A Competing Ordinance", url: clerk("5F7645B9-7180-F111-AB0E-001DD80216AA"),
    would: "Keeps the $50 application cap and allows move-in fees tied to real costs." },
];
export const PROPOSALS_CHECKED = "2027-01-01";

/** Who the owner-occupied exception could cover here. Null when it can't, because the building has more than six homes. */
export const ownerException = (homes?: number | null): string | null => homes != null && homes > 6 ? null
  : "Except for the Safer Homes Summary, these rules don't cover a building with six or fewer homes when the owner lives in it.";
