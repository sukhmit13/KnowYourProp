---
name: Professional Record evidence
description: Product scope and evidence limits for the property-scoped professional directory.
---

Professional Record is a buyer-diligence directory of who appears in the property's public records, not a recommendation or a ranking. All blocks and chips must remain neutral indigo/slate. Show the deciding body's matter outcomes, never a named person's success rate or inferred performance.

**Why:** The user explicitly prohibited verdict colors and personal performance statistics; property-level samples are small, outcomes belong to applications, and readers' intended uses differ.

**How to apply:** Preserve these limits when extending contractor, design-professional, expediter, representative, tax-attorney, or lender rows. Keep assessment dollars in Property Taxes and loan terms/reconciliation in Ownership & Title. Tax-appeal outcomes are attributed to the Board of Review, not the Assessor.

Citywide counts are deliberately excluded until Discovery's contact-slot coverage and date window can support them. Missing or ambiguous index membership means plain text, not an inactivity claim.

**Why:** The user identified incomplete permit-contact coverage and a limited rankings horizon as reasons active firms can be absent. The citywide tax-attorney aggregate also lacks a reliable outcome denominator and cannot support personal success rates.

**How to apply:** Do not add citywide counts or rates opportunistically. Use property-PIN appeal evidence for this section's matter counts, omit empty professions, and keep the fixed relative profession order with contiguous numbers derived from the report's current section position.

## Empty results versus retrieval limitations
A successful search that finds no property records is a valid empty result, not partial coverage. An inability to retrieve records is different and must remain explicit.

**Why:** The user clarified that absence of permit or zoning history is accurate when the search succeeds; only a failed or genuinely incomplete retrieval warrants a qualification.

**How to apply:** Do not conflate a published archive's ordinary date bounds with a retrieval failure. Explain archive scope and genuine source limitations at the bottom, and never turn an unavailable source into a confirmed zero.

## Review of December 25, 2026
- **User:** every trade with a public record of work on the property belongs in the list. An unknown City trade label is shown in the City's words, never dropped (`shared/permitContacts.ts`).
- The City's permit file has 15 contact slots. The site read four, and only types with the word "contractor", so later names and masons were lost.
- The section used to compare each permit's address with the typed one again. "S King Dr" is "S Dr Martin L King Jr Dr" in the City's file, so every name was dropped. The sources match records to the property; the roll-up no longer does.
- Tax appeals use both the Board of Review and the Assessor, counted apart for this property only. The Assessor names a representative with no firm.
- A contractor's lien claimant is listed when the document itself names them.
- An applicant is listed, with "trade not recorded", only when a permit names nobody else. The county's applicant is often the owner.
- **User:** the parcel number is the control. A permit with another parcel's number is left out when filed at one of the lot's other addresses, and kept with that number shown when filed at the report's own address. In the county's file, 1819 and 1825 W Division have one owner, but 5110 S King Dr (an exempt institute) and the tower parcels that also use that address do not. Same address does not prove same property.
- `shared/professionalRollUp.ts` runs in the browser as each source answers; the server adds title status, the attorney register and directory links once.
- The zoning history holds the signed Zoning Board decisions already; the separate lookup here counted them twice.
- **User (decided):** repeating names is fine. Permits, tax appeals and zoning history each keep showing their own professionals, because the Professional Record is the aggregate of everything in the report. The permit list and the record both read `permitPeople`, so they cannot disagree.

## The professionals search (`/professionals`), December 27, 2026
- The same lookups and roll-up as the report (`server/professionalSearch.ts`), with no report made. Lenders and recorded documents are left out.
- Anyone gets the preview: trade, kind of record and year. `previewOf` builds it field by field, because City work descriptions can hold names and phone numbers. Only a subscriber's answer holds the names; the page never receives them otherwise.
- Ten free looks a day, counted under a scrambled key. A repeat of the same address does not count.
- Nothing links to the page and no payment is connected: the owner has not decided how it is sold.
- Assessor and Board appeals need one parcel number. Without one they are "could not be checked", never "none".
- A general contractor whose every name word matches the buyer in the last sale before the permit is "Owner as General Contractor". An owner's company is not matched. The other trades on that permit are named beside them.
