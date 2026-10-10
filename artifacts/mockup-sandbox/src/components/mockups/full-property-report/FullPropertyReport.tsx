import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { BrandLogo } from "../print-samples/BrandLogo";
import "./FullPropertyReport.css";

const NOTICE = "FULL REPORT SAMPLE · CACHED SOURCE DATA · PARTIAL RESEARCH";
const DISCLOSURE =
  "Selected address, assessor, tax, and recorder-index fields come from dated app-cache records. Each item carries its source and limitations; remaining topics were not reviewed. Cached records are not live verification.";
const STATUS = "Not reviewed in the supplied cache";
const TREASURER_LOOKUP =
  "https://www.cookcountytreasurer.com/setsearchparameters.aspx?mode=PIN&searchpin=17-06-235-038-0000&isBusiness=false";

interface EvidenceRow {
  label: string;
  values: { label: string; value: string }[];
}
interface EvidenceRecord {
  badge: string;
  source: string;
  retrieved: string;
  fields?: { label: string; value: string }[];
  rows?: EvidenceRow[];
  qualification: string;
  href?: string;
  hrefLabel?: string;
}

interface Topic {
  id: string;
  title: string;
  purpose: string;
  questions: string[];
  verifyWith: string[];
  evidence?: EvidenceRecord;
}
interface Chapter {
  id: string;
  title: string;
  intro: string;
  topics: Topic[];
}

const chapters: Chapter[] = [
  {
    id: "location",
    title: "Location & Overview",
    intro: "Establish the subject address and location before interpreting any property or neighborhood evidence.",
    topics: [
      {
        id: "location-facts", title: "Location Facts",
        purpose: "A cached address match supplies the standardized Chicago address and community-area label.",
        questions: ["Was the cache match independently reconfirmed?", "Does its point match a parcel boundary?"],
        verifyWith: ["Current address and parcel lookup", "Parcel-boundary overlay"],
        evidence: {
          badge: "ADDRESS CACHE · MATCH NOT RECONFIRMED",
          source: "Application geocode_cache",
          retrieved: "Cached 7 Oct 2026 · 02:40 UTC",
          fields: [
            { label: "Standardized address", value: "1254 N MILWAUKEE AVE, CHICAGO, IL 60622" },
            { label: "Community area", value: "West Town" },
          ],
          qualification: "Cached address resolution only. No parcel boundary, address match, or location was independently checked for this report.",
        },
      },
      {
        id: "map", title: "Location Map",
        purpose: "This is the point returned by the address cache, not a verified building position or mapped parcel.",
        questions: ["Does this cached point fall inside the correct parcel?", "What does a current parcel map show?"],
        verifyWith: ["Parcel geometry", "Current source map"],
        evidence: {
          badge: "CACHED ADDRESS POINT · NOT A PARCEL MAP",
          source: "Application geocode_cache",
          retrieved: "Cached 7 Oct 2026 · 02:40 UTC",
          fields: [
            { label: "Latitude", value: "41.904660180805" },
            { label: "Longitude", value: "-87.668627275363" },
          ],
          qualification: "Cached address point only. Map image and parcel boundaries were not reviewed; coordinates do not establish a survey point or parcel boundary.",
        },
      },
      { id: "listing-snapshot", title: "Active Listing Snapshot", purpose: "Summarize public listing status and published terms, if a reliable match exists.", questions: ["Is there a current matched listing?", "Are its price, broker, and terms clearly attributed?"], verifyWith: ["Current listing source", "Listing match and retrieval date"] },
    ],
  },
  {
    id: "parcel",
    title: "Parcel & Building Details",
    intro: "Separate recorded parcel and improvement characteristics from measurements or facts that have not been independently checked.",
    topics: [
      {
        id: "parcel-record", title: "Parcel & PIN",
        purpose: "An exact-address lookup returned a high-confidence parcel identifier. This is a cached PIN result, not a boundary survey or legal-description review.",
        questions: ["Does the PIN’s mapped boundary match the property?", "Are adjoining or additional parcels involved?"],
        verifyWith: ["Current assessor parcel record", "Recorded legal description and parcel map"],
        evidence: {
          badge: "EXACT-ADDRESS CACHE MATCH · HIGH CONFIDENCE",
          source: "pin_lookup_cache · assessor_api + commercial",
          retrieved: "Cached 26 Sep 2026 · 18:02 UTC",
          fields: [
            { label: "PIN", value: "17-06-235-038-0000" },
            { label: "Cache match", value: "Exact-address lookup · confidence high" },
          ],
          qualification: "PIN lookup cache only. Parcel boundary and legal description have not been independently inspected or verified.",
        },
      },
      {
        id: "building-characteristics", title: "Building Characteristics",
        purpose: "These are fields from the assessor cache; they are not a site inspection or evidence of current operation or legal use.",
        questions: ["Do assessor characteristics match the present building?", "Have area, use, or condition been independently inspected?"],
        verifyWith: ["Assessor building record", "Measured or surveyed information"],
        evidence: {
          badge: "ASSESSOR-CACHED CHARACTERISTICS",
          source: "pin_lookup_cache · assessor_api + commercial · commercial_data",
          retrieved: "Cached 26 Sep 2026 · 18:02 UTC",
          fields: [
            { label: "Recorded building area", value: "2,200 sf" },
            { label: "Year built", value: "1916" },
            { label: "Property-type/use field", value: "Retail-Single Tenant" },
            { label: "Assessment record year", value: "2024" },
            { label: "Township", value: "West Chicago" },
            { label: "Assessor class estimate", value: "5-17" },
            { label: "Sheet reference", value: "T77-517s" },
          ],
          qualification: "Recorded/estimated assessor fields only. Building area and year have not been measured or inspected; the property-type/use field is not proof of current operation or legal use. No floor count or unit count was supplied.",
        },
      },
      {
        id: "site-measurements", title: "Site Area & Dimensions",
        purpose: "The assessor cache reports land area; it does not supply a boundary survey or field measurement.",
        questions: ["Does a survey confirm the boundary and dimensions?", "Does recorded land area match the parcel under review?"],
        verifyWith: ["Recorded parcel dimensions", "Current boundary survey"],
        evidence: {
          badge: "ASSESSOR-CACHED LAND AREA · NOT SURVEYED",
          source: "pin_lookup_cache · assessor_api + commercial · commercial_data",
          retrieved: "Cached 26 Sep 2026 · 18:02 UTC",
          fields: [{ label: "Recorded land area", value: "2,400 sf" }],
          qualification: "Assessor-recorded land area only. Not independently measured, surveyed, or confirmed against parcel boundaries.",
        },
      },
    ],
  },
  {
    id: "zoning",
    title: "Project Use & Zoning",
    intro: "Connect a stated intended use to the applicable land-use framework without treating a classification as a development approval.",
    topics: [
      { id: "project-type", title: "Project Type & Intended Use", purpose: "State the intended use supplied for the analysis and what remains unspecified.", questions: ["What use is actually proposed?", "Does the relevant report module depend on a project type?"], verifyWith: ["User-supplied project brief", "Planning and zoning confirmation"] },
      { id: "ward", title: "Ward & Alderperson", purpose: "Identify the applicable ward and elected office only after a parcel-level location match.", questions: ["Does the official boundary lookup place the parcel in this ward?", "Is the boundary source current?"], verifyWith: ["Official ward boundary", "Address or parcel overlay"] },
      {
        id: "zoning-details", title: "Zoning District Details",
        purpose: "The address-geocode cache returns a zoning classification. A cache label is not zoning clearance or an entitlement determination.",
        questions: ["Does the current official zoning map confirm this district?", "Are overlays, planned developments, or special approvals relevant?"],
        verifyWith: ["Current official zoning map", "Municipal zoning record and project-specific review"],
        evidence: {
          badge: "ADDRESS-CACHE CLASSIFICATION · NOT VERIFIED",
          source: "Application geocode_cache",
          retrieved: "Cached 7 Oct 2026 · 02:40 UTC",
          fields: [{ label: "Cached zoning classification", value: "B1-3" }],
          qualification: "Address-cache classification only. The zoning map boundary, overlays, use permissions, and project entitlements were not reviewed.",
        },
      },
      { id: "zoning-history", title: "Zoning History", purpose: "Summarize parcel-matched zoning actions and related filings, when retrieved.", questions: ["Are there site-specific hearings or changes?", "Do source documents identify the same parcel?"], verifyWith: ["Council and zoning-board records", "Filed documents"] },
    ],
  },
  {
    id: "use-analysis",
    title: "Project Use Analysis",
    intro: "Use-specific analysis depends on a project type. No use has been selected or assumed for this sample.",
    topics: [
      { id: "use-type", title: "Selected Project Use", purpose: "Declare the intended use before selecting relevant market, access, or demand evidence.", questions: ["Has a use been selected by the user?", "Which modules genuinely apply to that use?"], verifyWith: ["User-supplied project brief", "Applicable use-specific inputs"] },
      { id: "conditional-modules", title: "Conditional Use Modules", purpose: "Surface only the modules relevant to a chosen use—for example, childcare, grocery, vehicle ownership, or senior-population analysis.", questions: ["Which modules apply to the selected use?", "Do their service areas and dates match the analysis?"], verifyWith: ["Use-specific program documentation", "Comparable geography and period"] },
    ],
  },
  {
    id: "incentives",
    title: "Location-Based Incentives",
    intro: "A zone map or program screen is only a preliminary geography check; it does not establish eligibility, an award, or a tax outcome.",
    topics: [
      { id: "incentive-zone-screen", title: "Zone & District Screens", purpose: "List the location-based screens used by the report and the result for each, only after boundary matching.", questions: ["Does the confirmed parcel intersect an applicable boundary?", "Is the boundary version current?"], verifyWith: ["Published program maps", "Confirmed parcel geometry"] },
      { id: "incentive-program-fit", title: "Program Fit & Application", purpose: "Separate preliminary geography from project-level rules, application requirements, and funding availability.", questions: ["Is the proposed applicant and use eligible?", "Is the program accepting applications?"], verifyWith: ["Current program rules", "Program administrator and counsel"] },
    ],
  },
  {
    id: "taxes",
    title: "Property Taxes",
    intro: "Present billed taxes, assessments, exemptions, and appeal history as separate evidence streams with explicit tax years.",
    topics: [
      {
        id: "tax-bill", title: "Property Tax Bill",
        purpose: "Detailed cached year rows show billed tax, installments, and the cached balance/status; they are not a fresh payment-status check.",
        questions: ["Does a current Treasurer record confirm the year, bill, and balance?", "Has payment status changed since the cache refresh?"],
        verifyWith: ["Current Treasurer PIN lookup", "PIN and tax-year match"],
        evidence: {
          badge: "DETAILED TAX-YEAR CACHE ROWS · NOT LIVE PAYMENT STATUS",
          source: "property_tax_cache · PIN 17-06-235-038-0000",
          retrieved: "Last success 9 Oct 2026 · 20:09 UTC",
          rows: [
            { label: "2025", values: [{ label: "Billed", value: "$17,468.29" }, { label: "Installment 1", value: "$9,298.51" }, { label: "Installment 2", value: "$8,169.78" }, { label: "Cached due / status", value: "$0.00 · Paid" }] },
            { label: "2024", values: [{ label: "Billed", value: "$16,906.35" }, { label: "Installment 1", value: "$7,758.47" }, { label: "Installment 2", value: "$9,147.88" }, { label: "Cached due / status", value: "$0.00 · Paid" }] },
            { label: "2023", values: [{ label: "Billed", value: "$14,106.31" }, { label: "Installment 1", value: "$7,542.17" }, { label: "Installment 2", value: "$6,564.14" }, { label: "Cached due / status", value: "$0.00 · Paid" }] },
          ],
          qualification: "Tax years use the cached detailed rows. Cached paid status and balance are not a new Treasurer lookup or present-day payment certification. The cache summary labels its most-recent year 2026, which conflicts with the latest detailed row (2025); the detailed rows are shown here and the amount is not labeled 2026.",
          href: TREASURER_LOOKUP,
          hrefLabel: "Open Cook County Treasurer PIN lookup · lookup link, not a bill PDF",
        },
      },
      {
        id: "assessment-history", title: "Assessment & Valuation History",
        purpose: "A cached assessor record contains a 2024 assessment-year label and classification fields; no assessed dollar value is in the supplied record.",
        questions: ["What current source records an assessed amount?", "Were exemptions or appeal decisions documented?"],
        verifyWith: ["Assessor valuation history", "Classification, exemptions, and appeal records"],
        evidence: {
          badge: "ASSESSOR-CACHED CLASSIFICATION · NO VALUE PROVIDED",
          source: "pin_lookup_cache · assessor_api + commercial · commercial_data",
          retrieved: "Cached 26 Sep 2026 · 18:02 UTC",
          fields: [
            { label: "Assessment data year", value: "2024" },
            { label: "Assessor class estimate", value: "5-17" },
          ],
          qualification: "The supplied cache does not contain an assessed-dollar value, exemption result, or appeal outcome. No appraisal or current valuation is stated.",
        },
      },
      { id: "tax-appeals", title: "Exemptions & Appeals", purpose: "List reported exemption and appeal entries without implying a future tax result.", questions: ["Are any applications or appeals documented?", "Is a decision final, pending, or absent?"], verifyWith: ["Assessor and Board of Review", "Treasurer payment and balance record"] },
    ],
  },
  {
    id: "permits",
    title: "Permits & Violations",
    intro: "Tell approved, completed, open, and missing permit information apart; a record search does not replace an inspection.",
    topics: [
      { id: "permit-history", title: "Permit History", purpose: "Summarize matched permit records, applicants, scopes, issue dates, and status.", questions: ["Does the record point to this parcel or only the street?", "Was a permit finaled?"], verifyWith: ["City building-permit records", "Associated permit documents"] },
      { id: "violations", title: "Building Violations", purpose: "Distinguish open violations from resolved records and note source retrieval dates.", questions: ["What is the reported status?", "Does an open record have later updates?"], verifyWith: ["Building-violation records", "Inspection and resolution documents"] },
      { id: "inspection", title: "Site & Building Condition", purpose: "Separate recorded observations from current professional site or property inspections.", questions: ["Was the property physically inspected?", "Are conditions, systems, and access documented?"], verifyWith: ["Qualified site inspection", "Building and environmental professionals"] },
    ],
  },
  {
    id: "historic",
    title: "Historic Status",
    intro: "Distinguish a survey signal from local, state, or federal designation and its applicable review process.",
    topics: [
      { id: "historic-survey", title: "Historic Survey & Designation", purpose: "Record any mapped survey rating or confirmed designation with its boundary and date.", questions: ["Is there an actual designation?", "Does it apply to this parcel or merely the area?"], verifyWith: ["Municipal landmark records", "State and federal designation records"] },
      { id: "demolition-review", title: "Historic Review & Demolition", purpose: "Identify potential review steps without inferring a restriction or eligibility.", questions: ["Is a review process applicable?", "What documentation does the responsible agency require?"], verifyWith: ["Historic review staff", "Applicable preservation records"] },
    ],
  },
  {
    id: "professionals",
    title: "Professional Record",
    intro: "Connect names and roles to dated public documents rather than suggesting an endorsement or active relationship.",
    topics: [
      { id: "professional-record", title: "Recorded Professionals", purpose: "Organize documented permit contacts, design professionals, attorneys, and lenders by source record.", questions: ["Is the role supported by an identifiable filing?", "What is the filing date and scope?"], verifyWith: ["Permit and zoning documents", "Recorded filing and court documents"] },
    ],
  },
  {
    id: "ownership",
    title: "Ownership & Title",
    intro: "A transaction entry is not proof of current ownership; title status requires current source review.",
    topics: [
      { id: "ownership-history", title: "Recorded Ownership & Sale History", purpose: "Organize dated instrument and sale entries while distinguishing transaction price from value.", questions: ["Is the grantor, grantee, and date documented?", "Is the instrument matched to the correct PIN?"], verifyWith: ["Recorder instruments and deed history", "Parcel and legal description"] },
      {
        id: "title-search", title: "Liens & Title Review",
        purpose: "The app has cached a recorder-index count and a separate debt-snapshot count. Neither is a current title search or an opinion on recorded debt.",
        questions: ["What do the underlying recorder instruments establish?", "What does a current professional title search show?"],
        verifyWith: ["Underlying recorded instruments", "Current title commitment and qualified review"],
        evidence: {
          badge: "RECORDER INDEX ONLY · NO TITLE CONCLUSION",
          source: "Recorder index cache",
          retrieved: "Scraped 26 Sep 2026 · 18:03 UTC",
          fields: [
            { label: "Index entries", value: "15" },
            { label: "Separate debt-snapshot documents", value: "15" },
            { label: "Debt snapshot generated", value: "7 Oct 2026" },
          ],
          qualification: "The debt snapshot has no anchor document date; source and acquisition method are unknown. Underlying documents were not reviewed. Empty active-debt or lien arrays do not establish that no debt or liens exist. Current ownership, title, legal status, and any sale details remain unverified.",
        },
      },
    ],
  },
  {
    id: "business-licenses",
    title: "Business Licenses",
    intro: "Reported licenses and operating status require address matching and current city-record verification.",
    topics: [
      { id: "licensed-operators", title: "Site Business Licenses", purpose: "Organize licensed business names, license classes, operators, and effective dates when recorded.", questions: ["Is the license for this exact address and suite?", "Is it active, expired, or revoked as of the record date?"], verifyWith: ["Municipal business-license records", "License and premises match"] },
    ],
  },
  {
    id: "listing",
    title: "Active Listing",
    intro: "Listing claims are attributable market information, not an independently verified sale, valuation, or offering.",
    topics: [
      { id: "listing-status", title: "Listing Status & Terms", purpose: "Separate publisher, listing status, broker, and terms from independently verified ownership.", questions: ["Was the listing current when retrieved?", "Is the address and suite an exact match?"], verifyWith: ["Current listing and publisher", "Broker-provided materials, if authorized"] },
      { id: "listing-financials", title: "Published Financials & Unit Mix", purpose: "Show only explicitly sourced, publisher-claimed financials and unit data.", questions: ["Are unit and rent figures explicitly stated?", "Are financials actual, asking, or pro forma?"], verifyWith: ["Offering documents and source date", "Primary lease and rent-roll records"] },
    ],
  },
  {
    id: "market",
    title: "Mortgage & Lending Market",
    intro: "Neighborhood-level lending and transaction context is not a loan offer, subject-site comparable, or valuation.",
    topics: [
      { id: "hmda", title: "Residential Mortgage Market (HMDA)", purpose: "Show defined-area lending patterns separately from a mortgage quote or site valuation.", questions: ["Are geography, borrower cohort, and time period clear?", "Are aggregation limitations described?"], verifyWith: ["Published HMDA loan-level or summary data", "Geographic and reporting-period definitions"] },
      { id: "transaction-trends", title: "Area Transaction Trends", purpose: "Describe matched area-level deed activity by year and property type.", questions: ["Does the geography match the subject's context?", "Are counts, years, and property classes identified?"], verifyWith: ["Recorded sales dataset", "Defined geography and time period"] },
      { id: "comparables", title: "Recently Sold Comps", purpose: "Explain comparable sales as candidate evidence, not a professional appraisal.", questions: ["Are size, type, timing, and location comparable?", "Are sale terms and source known?"], verifyWith: ["Recorded sale instruments", "Property and transaction-level detail"] },
      { id: "sba-lending", title: "Commercial Lending (SBA)", purpose: "Show area lending programs separately from a promise of financing or eligibility.", questions: ["What loan program and time period are represented?", "Are recorded counts or amounts properly scoped?"], verifyWith: ["SBA lending records", "Program rules and area definitions"] },
    ],
  },
  {
    id: "development-potential",
    title: "Development Potential & Rental Market",
    intro: "Development capacity, permitted use, asking rents, and short-term rental rules are distinct questions.",
    topics: [
      { id: "development-envelope", title: "FAR & Buildable Envelope", purpose: "Show verified lot area, zoning, dimensional rules, and the assumptions needed for a preliminary envelope.", questions: ["Are lot area and district independently verified?", "Have setbacks, bonuses, overlays, and code provisions been reviewed?"], verifyWith: ["Parcel dimensions and current zoning", "Architect and zoning counsel"] },
      { id: "long-term-rents", title: "Long-Term Rental Market", purpose: "Identify dated asking-rent evidence separately from executed leases and achieved rent.", questions: ["Are unit sizes, terms, and asking dates comparable?", "Is the source coverage representative?"], verifyWith: ["Current listing source and methodology", "Executed lease and operating data"] },
      { id: "short-term-rents", title: "Short-Term Rental Market", purpose: "Separate listing activity and asking rates from lawful operation, bookings, and earned revenue.", questions: ["Are rules applicable to this property and use?", "Does asking data represent booked or achieved results?"], verifyWith: ["Current municipal regulations", "Platform observations and methodology"] },
    ],
  },
  {
    id: "safety",
    title: "Safety & Crime",
    intro: "Crime data are event reports in a defined place and period; they are not a measure of an address's safety.",
    topics: [
      { id: "crime-incident-data", title: "Reported Incident Data", purpose: "Explain data dates, categories, geography, counts, and the limits of public incident reporting.", questions: ["What period and incident categories are represented?", "Does the map location match the intended area?"], verifyWith: ["Published incident data", "Collection definitions and update dates"] },
      { id: "new-business-license-activity", title: "New Business License Activity", purpose: "Separate nearby licensing filings from confirmed openings or current business operation.", questions: ["Does the license refer to the corridor or exact site?", "Has opening and operating status been confirmed?"], verifyWith: ["Municipal license application and status", "Operator confirmation, if available"] },
    ],
  },
  {
    id: "proximity",
    title: "Proximity & Neighborhood Intelligence",
    intro: "Nearby places are useful context only when search radius, current status, and parcel origin are made explicit.",
    topics: [
      { id: "proximity", title: "Nearby Destinations & Services", purpose: "Show verified nearby destinations, routes, and radius alongside the method used to count them.", questions: ["Is distance straight-line or route-based?", "Are location, operational status, and radius clear?"], verifyWith: ["Dated place inventory", "Verified parcel-origin coordinates"] },
      { id: "schools", title: "Nearby CPS Schools & Childcare", purpose: "Separate school and provider proximity from enrollment, eligibility, boundaries, or available capacity.", questions: ["Is this a CPS school or childcare provider?", "Are enrollment and service boundaries current?"], verifyWith: ["Chicago Public Schools records", "State childcare records and defined radius"] },
      { id: "worship", title: "Places of Worship", purpose: "Present mapped nearby organizations as a dated directory, not an endorsement or service assessment.", questions: ["Is the location current and correctly matched?", "What radius and source are included?"], verifyWith: ["Dated place directory", "Verified site coordinates"] },
      { id: "upcoming-development", title: "Upcoming Real Estate Developments", purpose: "Distinguish announced or filed projects from approved, financed, or completed construction.", questions: ["Is there a dated filing or authoritative announcement?", "What is its current approval and construction status?"], verifyWith: ["Permit and zoning filings", "Current project announcement and status"] },
    ],
  },
  {
    id: "transit",
    title: "Transit & Transportation",
    intro: "Stops, lines, ridership, and walk or drive times are separate measures with their own sources and retrieval dates.",
    topics: [
      { id: "transit-access", title: "Transit Access & Ridership", purpose: "Show matched CTA, rail, and other transit information with clear distances and dated ridership periods.", questions: ["Are stops and routes operating?", "Is distance parcel-to-stop or an approximate search radius?"], verifyWith: ["CTA and transit-agency data", "Route schedules and ridership period"] },
      { id: "vehicle-transport", title: "Transportation & Vehicle Context", purpose: "Separate area vehicle-ownership trends from individual access or travel-time estimates.", questions: ["Are survey year and geography defined?", "Were travel routes actually calculated?"], verifyWith: ["Census vehicle-availability tables", "Dated route and street network"] },
    ],
  },
  {
    id: "people",
    title: "People & Demographics",
    intro: "Area-level estimates describe a chosen geography and time period, not the occupants or customers of an individual property.",
    topics: [
      { id: "demographic-trends", title: "Demographic Trends", purpose: "Label estimates, community or census geography, comparison years, and margins of uncertainty.", questions: ["What area and year does the statistic describe?", "Are estimate, count, and trend distinguishable?"], verifyWith: ["Published census and ACS tables", "Geography and margin-of-error definitions"] },
      { id: "languages", title: "Languages Spoken", purpose: "Describe area-level language estimates without assigning characteristics to a property or individual.", questions: ["Is the population denominator stated?", "Does the geography match the displayed area?"], verifyWith: ["Dated demographic tables", "Community or tract boundary"] },
      { id: "political-profile", title: "Political Profile", purpose: "Describe dated electoral geography and totals, not predicted opinion or political preference.", questions: ["Which contest, district, and election year?", "Are totals and geography explicit?"], verifyWith: ["Official election results", "District boundary and election date"] },
    ],
  },
  {
    id: "culture",
    title: "Entertainment & Culture",
    intro: "Nearby recognition, murals, cultural assets, and landmark signals should be listed with source dates and distinct scopes.",
    topics: [
      { id: "culture-records", title: "Cultural Places & Recognition", purpose: "List source-attributed galleries, dining recognitions, murals, and cultural destinations.", questions: ["What organization or registry made the designation?", "Does it refer to this site or the surrounding area?"], verifyWith: ["Named awarding or registry organization", "Public-art and landmark inventories"] },
    ],
  },
  {
    id: "news",
    title: "Neighborhood News & Intelligence",
    intro: "Published coverage gives reported context; it is not a current official record or substitute for primary documents.",
    topics: [
      { id: "site-news", title: "Site-Specific Coverage", purpose: "Attribute any article directly tied to the address, people, or project and note publication date.", questions: ["Does the article actually concern this property?", "Are later corrections or updates available?"], verifyWith: ["Publisher and article page", "Publication date and follow-up coverage"] },
      { id: "neighborhood-news", title: "Neighborhood News", purpose: "Provide attributed neighborhood-level coverage with its date and geographic relevance.", questions: ["What is the article's scope?", "Is it reporting, analysis, or opinion?"], verifyWith: ["Publisher and original article", "Neighborhood and publication date"] },
      { id: "corridor-news", title: "Corridor Intelligence", purpose: "Summarize business and development coverage specific to the relevant corridor.", questions: ["Does the coverage include this block or a larger corridor?", "Is the change proposed, underway, or completed?"], verifyWith: ["Publisher and original article", "Address and project-status confirmation"] },
    ],
  },
];

const allIds = chapters.flatMap((chapter) => chapter.topics.map((topic) => topic.id));
const cachedSources = [
  {
    section: "Address & geocode cache",
    source: "Application geocode_cache",
    retrieved: "7 Oct 2026 · 02:40 UTC",
    detail: "Standardized address, cached point, West Town label, and B1-3 zoning field.",
    topics: ["location-facts", "map", "zoning-details"],
  },
  {
    section: "PIN & assessor",
    source: "pin_lookup_cache · assessor_api + commercial",
    retrieved: "26 Sep 2026 · 18:02 UTC",
    detail: "High-confidence PIN match and selected commercial_data assessor fields.",
    topics: ["parcel-record", "building-characteristics", "site-measurements", "assessment-history"],
  },
  {
    section: "Property tax",
    source: "property_tax_cache",
    retrieved: "Last success 9 Oct 2026 · 20:09 UTC",
    detail: "Detailed 2023–2025 tax-year rows; the 2025 amount is not assigned to 2026.",
    topics: ["tax-bill"],
  },
  {
    section: "Recorder index",
    source: "Recorder index cache",
    retrieved: "15 entries · scraped 26 Sep 2026 · 18:03 UTC",
    detail: "Index count only; the underlying instruments were not reviewed.",
    topics: ["title-search"],
  },
  {
    section: "Debt snapshot",
    source: "App debt snapshot",
    retrieved: "15 documents · generated 7 Oct 2026",
    detail: "No document-date anchor; source and acquisition method are unknown.",
    topics: ["title-search"],
  },
];

function IncludedGroup({ chapter, selected, setSelected }: {
  chapter: Chapter;
  selected: string[];
  setSelected: (next: string[]) => void;
}) {
  const groupRef = useRef<HTMLInputElement>(null);
  const ids = chapter.topics.map((topic) => topic.id);
  const selectedCount = ids.filter((id) => selected.includes(id)).length;
  useEffect(() => {
    if (groupRef.current) groupRef.current.indeterminate = selectedCount > 0 && selectedCount < ids.length;
  }, [selectedCount, ids.length]);
  return (
    <section className="fr-select-group">
      <label className="fr-select-parent">
        <input
          ref={groupRef}
          type="checkbox"
          checked={selectedCount === ids.length}
          aria-label={`Include ${chapter.title}`}
          onChange={() => setSelected(
            selectedCount === ids.length
              ? selected.filter((id) => !ids.includes(id))
              : [...new Set([...selected, ...ids])],
          )}
        />
        <span>{chapter.title}</span>
        <span className="fr-select-count">{selectedCount}/{ids.length}</span>
      </label>
      {chapter.topics.map((topic) => (
        <label className="fr-select-child" key={topic.id}>
          <input
            type="checkbox"
            checked={selected.includes(topic.id)}
            aria-label={`Include ${topic.title}`}
            onChange={() => setSelected(
              selected.includes(topic.id)
                ? selected.filter((id) => id !== topic.id)
                : [...selected, topic.id],
            )}
          />
          <span>{topic.title}</span>
        </label>
      ))}
    </section>
  );
}

function ReportTopline({ eyebrow, pageNumber }: { eyebrow: string; pageNumber: number }) {
  return (
    <header className="fr-topline">
      <div className="fr-brand">
        <BrandLogo size={15} />
        <span>KNOW YOUR PROPERTY</span>
        <i> / </i>
        <span>{eyebrow}</span>
      </div>
      <span className="fr-folio">{String(pageNumber).padStart(2, "0")}</span>
    </header>
  );
}

function ReportFooter({ pageNumber }: { pageNumber: number }) {
  return (
    <footer className="fr-footer">
      <span>{NOTICE} · {DISCLOSURE}</span>
      <span className="fr-folio">1254 N MILWAUKEE / {String(pageNumber).padStart(2, "0")}</span>
    </footer>
  );
}

function ReportPage({ pageNumber, eyebrow, children }: {
  pageNumber: number;
  eyebrow: string;
  children: ReactNode;
}) {
  return (
    <article className="fr-page" data-fullreport-page={pageNumber} aria-label={`Report page ${pageNumber}: ${eyebrow}`}>
      <ReportTopline eyebrow={eyebrow} pageNumber={pageNumber} />
      <div className="fr-page-body">{children}</div>
      <div className="fr-page-alert"><span>{NOTICE}</span>{DISCLOSURE}</div>
      <ReportFooter pageNumber={pageNumber} />
    </article>
  );
}

function TopicCard({ topic, index }: { topic: Topic; index: number }) {
  return (
    <section className={`fr-topic${topic.evidence ? " fr-topic-backed" : ""}`}>
      <div className="fr-topic-heading">
        <span className="fr-topic-index">{String(index + 1).padStart(2, "0")}</span>
        <h3>{topic.title}</h3>
        <span className={topic.evidence ? "fr-status fr-status-backed" : "fr-status"}>
          {topic.evidence?.badge ?? STATUS}
        </span>
      </div>
      <p className="fr-purpose">{topic.purpose}</p>
      {topic.evidence && (
        <div className="fr-record">
          <div className="fr-record-heading">
            <span>RECORD-BACKED FIELDS</span>
            <span>{topic.evidence.retrieved}</span>
          </div>
          {topic.evidence.fields && (
            <dl className="fr-record-fields">
              {topic.evidence.fields.map((field) => (
                <div key={field.label}>
                  <dt>{field.label}</dt>
                  <dd>{field.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {topic.evidence.rows && (
            <div className="fr-tax-years">
              {topic.evidence.rows.map((row) => (
                <section className="fr-tax-year" key={row.label}>
                  <h4>{row.label} tax year</h4>
                  {row.values.map((field) => (
                    <div className="fr-tax-field" key={field.label}>
                      <span>{field.label}</span>
                      <strong>{field.value}</strong>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          )}
          <div className="fr-record-source">
            <span>SOURCE</span>
            <strong>{topic.evidence.source}</strong>
          </div>
          <p className="fr-record-qualification">{topic.evidence.qualification}</p>
          {topic.evidence.href && (
            <a className="fr-record-link" href={topic.evidence.href} target="_blank" rel="noreferrer">
              {topic.evidence.hrefLabel ?? "Open source lookup"}
            </a>
          )}
        </div>
      )}
      <div className="fr-evidence-pair">
        <div className="fr-evidence-cell">
          <span>NEXT QUESTIONS TO RESOLVE</span>
          <ul>{topic.questions.map((question) => <li key={question}>{question}</li>)}</ul>
        </div>
        <div className="fr-evidence-cell">
          <span>{topic.evidence ? "ADDITIONAL RECORDS TO REVIEW" : "RECORDS TO CONSULT · NOT REVIEWED"}</span>
          <ul>{topic.verifyWith.map((record) => <li key={record}>{record}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}

export function FullPropertyReport() {
  const [selected, setSelected] = useState<string[]>([...allIds]);
  const included = useMemo(
    () => chapters.filter((chapter) => chapter.topics.some((topic) => selected.includes(topic.id))),
    [selected],
  );
  const chapterPages = included.flatMap((chapter, sectionIndex) => {
    const topics = chapter.topics.filter((topic) => selected.includes(topic.id));
    // Rich record sections need another page, not smaller type or clipped notes.
    const topicsPerPage = ["parcel", "taxes"].includes(chapter.id) ? 2 : topics.length;
    return Array.from({ length: Math.ceil(topics.length / topicsPerPage) }, (_, part) => ({
      ...chapter,
      topics: topics.slice(part * topicsPerPage, (part + 1) * topicsPerPage),
      sectionIndex,
      part,
    }));
  });
  const pageCount = chapterPages.length + 3;
  const includedCachedSources = cachedSources.filter((source) =>
    source.topics.some((topicId) => selected.includes(topicId)),
  );

  return (
    <main className="fr-report">
      <div className="fr-workspace">
        <aside className="fr-controls" aria-label="Choose report sections">
          <div className="fr-controls-head">
            <div className="fr-controls-kicker">REPORT FORMAT · COMPLETE OUTLINE</div>
            <h2>Build your report</h2>
            <p>Include full sections or select individual subsections. Cached fields carry their source, retrieval date, and qualification into print.</p>
          </div>
          <div className="fr-actions">
            <button type="button" onClick={() => setSelected([...allIds])}>Select all</button>
            <button type="button" onClick={() => setSelected([])}>Clear all</button>
          </div>
          <div className="fr-select-list">
            {chapters.map((chapter) => (
              <IncludedGroup
                key={chapter.id}
                chapter={chapter}
                selected={selected}
                setSelected={setSelected}
              />
            ))}
          </div>
          <p className="fr-sticky-disclosure"><strong>PARTIAL RESEARCH.</strong> Cached fields are labeled by source. Remaining topics stay marked not reviewed.</p>
          <p className="fr-live-count" aria-live="polite">
            {selected.length} of {allIds.length} subsections · {pageCount} report pages
          </p>
          <button type="button" className="fr-print-button" disabled={selected.length === 0} onClick={() => window.print()}>
            Print selected report
          </button>
          <p className="fr-controls-note">{NOTICE}</p>
        </aside>

        <div className="fr-pages" aria-label="Full report sample preview">
          <article className="fr-page fr-cover" data-fullreport-page="1" aria-label="Report cover">
            <div className="fr-cover-header">
              <div className="fr-cover-brand">
                <span className="fr-cover-logo"><BrandLogo size={29} whiteOutline /></span>
                <span>KNOW YOUR PROPERTY <i> / </i> PROPERTY RESEARCH</span>
              </div>
              <span className="fr-cover-edition">PARTIAL RESEARCH SAMPLE</span>
            </div>
            <div className="fr-cover-rule" />
            <div className="fr-cover-main">
              <div className="fr-eyebrow">PARCEL &amp; PROPERTY DOSSIER · SAMPLE</div>
              <h1>1254 N<br />Milwaukee</h1>
              <p className="fr-cover-deck">A full-length property report, populated only with the address and source-dated fields available in the app cache. Other subjects remain open for research.</p>
              <div className="fr-address-chip"><span>CACHED ADDRESS MATCH · NOT RECONFIRMED</span><strong>1254 N MILWAUKEE AVE<br />CHICAGO, IL 60622</strong></div>
              <div className="fr-cover-callout">
                <span>RESEARCH STATUS</span>
                <strong>CACHED SOURCE DATA · PARTIAL RESEARCH</strong>
                <p>Selected address, assessor, tax, and recorder-index fields appear with their cache dates and limits. Other report topics remain unreviewed; no new records were fetched for this sample.</p>
              </div>
            </div>
            <div className="fr-cover-bottom">
              <span>FULL REPORT FORMAT · PORTRAIT EDITION</span>
              <span>Cached records · remaining topics not reviewed</span>
            </div>
          </article>

          <ReportPage pageNumber={2} eyebrow="REPORT SCOPE">
            <div className="fr-eyebrow">HOW TO READ THIS REPORT SAMPLE</div>
            <h2 className="fr-page-title">Cached research.<br /><em>Remaining gaps are clear.</em></h2>
            <p className="fr-intro">The report combines the cached address and PIN match with selected assessor, tax, and recorder-index fields. These dated cache records are not live verification; other report subjects remain explicitly unreviewed.</p>
            <div className="fr-scope-table">
              <div className="fr-scope-row fr-scope-header"><span>REPORT ITEM</span><span>STATUS IN THIS SAMPLE</span></div>
              <div className="fr-scope-row"><strong>Address &amp; location point</strong><span>Address-cache match; cached point and zoning field not independently confirmed.</span></div>
              <div className="fr-scope-row"><strong>Parcel, assessor &amp; building fields</strong><span>{["parcel-record", "building-characteristics", "site-measurements", "assessment-history"].some((id) => selected.includes(id)) ? "Selected PIN and assessor fields are source-dated; boundaries and measurements remain unverified." : "No parcel or assessor fields selected for this export."}</span></div>
              <div className="fr-scope-row"><strong>Property Taxes</strong><span>{selected.includes("tax-bill") ? "Detailed cached rows for tax years 2023–2025; latest detailed row is 2025." : "No tax values selected for this export."}</span></div>
              <div className="fr-scope-row"><strong>Ownership &amp; title</strong><span>{selected.includes("title-search") ? "Recorder-index count only; instruments and current title not reviewed." : "No recorder-index details selected for this export."}</span></div>
              <div className="fr-scope-row"><strong>Other report sections</strong><span>Not reviewed; no market, neighborhood, permit, or entitlement result is asserted.</span></div>
            </div>
            <div className="fr-cached-summary">
              {selected.includes("parcel-record") && <div><span>PIN · CACHE MATCH</span><strong>17-06-235-038-0000</strong></div>}
              {selected.includes("zoning-details") && <div><span>CACHED ZONING FIELD</span><strong>B1-3</strong></div>}
              {selected.some((id) => ["building-characteristics", "site-measurements"].includes(id)) && <div><span>ASSESSOR AREA FIELDS</span><strong>{selected.includes("building-characteristics") ? "2,200 sf building" : ""}{selected.includes("building-characteristics") && selected.includes("site-measurements") ? " · " : ""}{selected.includes("site-measurements") ? "2,400 sf land" : ""}</strong></div>}
              {selected.includes("tax-bill") && <div><span>2025 BILL · CACHED ROW</span><strong>$17,468.29</strong></div>}
              {selected.includes("title-search") && <div><span>RECORDER INDEX · NOT TITLE SEARCH</span><strong>15 entries</strong></div>}
            </div>
            <div className="fr-section-directory">
              <div className="fr-directory-head">
                <span>SELECTED REPORT SECTIONS</span>
                <span>{String(included.length).padStart(2, "0")} OF {String(chapters.length).padStart(2, "0")}</span>
              </div>
              {included.length > 0 ? included.map((chapter, index) => (
                <div className="fr-directory-row" key={chapter.id}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <span>{chapter.title}</span>
                  <span>{chapter.topics.filter((topic) => selected.includes(topic.id)).length} selected</span>
                </div>
              )) : <p className="fr-no-selection">No research sections selected. Cover and report-scope page remain.</p>}
            </div>
            <p className="fr-data-protocol"><strong>INTERPRETATION RULE:</strong> A missing or unsearched record is not evidence that the property has no history, issue, tax, permit, designation, or market activity.</p>
          </ReportPage>

          {chapterPages.map((chapter, index) => {
            const chapterTopics = chapter.topics;
            const backedCount = chapterTopics.filter((topic) => topic.evidence).length;
            const unreviewedCount = chapterTopics.length - backedCount;
            return (
            <ReportPage
              key={`${chapter.id}-${chapter.part}`}
              pageNumber={index + 3}
              eyebrow={chapter.title.toUpperCase()}
            >
              <div className="fr-eyebrow">PROPERTY RESEARCH · {String(chapter.sectionIndex + 1).padStart(2, "0")} / {String(included.length).padStart(2, "0")}{chapter.part > 0 ? " · CONTINUED" : ""}</div>
              <h2 className="fr-page-title">{chapter.title}</h2>
              <p className="fr-intro">{chapter.intro}</p>
              <div className="fr-chapter-ribbon">
                <span>SUBJECT</span><strong>1254 N Milwaukee</strong>
                <span className="fr-chip">ADDRESS AS SUPPLIED</span>
              </div>
              {chapter.id === "use-analysis" && (
                <div className="fr-conditional-callout">
                  <span>NO PROJECT TYPE SELECTED</span>
                  <p>Project Use Analysis is use-dependent. No childcare, grocery, auto, lodging, demand, or other conditional analysis has been selected, tested, or attributed to this address.</p>
                </div>
              )}
              {chapter.id === "incentives" && (
                <div className="fr-conditional-callout">
                  <span>GEOGRAPHIC SCREEN ≠ ELIGIBILITY</span>
                  <p>The website’s location-based program screens are not results for this address. Parcel boundaries, program maps, current rules, and application eligibility remain unverified.</p>
                </div>
              )}
              <div className="fr-topic-list">
                {chapterTopics.map((topic, topicIndex) => (
                  <TopicCard key={topic.id} topic={topic} index={topicIndex} />
                ))}
              </div>
              <div className="fr-conclusion-line">
                <span>SOURCE &amp; REVIEW STATUS</span>
                <strong>
                  {backedCount > 0
                    ? `${backedCount} cache-backed subsection${backedCount === 1 ? "" : "s"}${unreviewedCount > 0 ? ` · ${unreviewedCount} selected topic${unreviewedCount === 1 ? "" : "s"} not reviewed` : ""}`
                    : STATUS}
                </strong>
              </div>
            </ReportPage>
          ); })}

          <ReportPage pageNumber={pageCount} eyebrow="RESEARCH LIMITS & NEXT STEPS">
            <div className="fr-eyebrow">FINAL PAGE · SOURCE &amp; DECISION BOUNDARIES</div>
            <h2 className="fr-page-title">What this sample<br />does—and does not—establish.</h2>
            <p className="fr-intro">Some findings on preceding pages are supported by existing app-cache records. No fresh direct queries were made for this design update; all other subject areas remain to be researched.</p>
            <div className="fr-limit-grid">
              <section><span>USED</span><h3>Dated app-cache records</h3><p>The address/geocode, PIN/assessor, detailed tax, and recorder-index excerpts each carry their source date and limitations.</p></section>
              <section><span>STILL OPEN</span><h3>Other report topics</h3><p>Permits, current title, listing, markets, appeal outcomes, incentives, transit, demographics, nearby sites, and coverage remain unreviewed.</p></section>
            </div>
            <div className="fr-verify-register">
              <div className="fr-directory-head"><span>CACHE SOURCE REGISTER</span><span>NOT LIVE VERIFICATION</span></div>
              {includedCachedSources.length > 0 ? includedCachedSources.map((record) => (
                <div className="fr-register-row" key={record.section}><strong>{record.section}</strong><span>{record.source}<br />{record.retrieved}</span><p>{record.detail}</p></div>
              )) : (
                <p className="fr-register-empty">No section containing cached data is selected. The selected topics remain marked not reviewed.</p>
              )}
            </div>
            <div className="fr-final-warning">
              <strong>NOT AN INVESTMENT, LEGAL, TAX, ZONING, OR VALUATION OPINION.</strong>
              <p>Cache excerpts do not establish current site condition, title, use permission, capacity, eligibility, or entitlement. A decision-ready report requires dated records, parcel-boundary and zoning checks, and qualified review.</p>
            </div>
          </ReportPage>

        </div>
      </div>
    </main>
  );
}

export default FullPropertyReport;
