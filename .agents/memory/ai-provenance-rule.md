---
name: AI provenance rule
description: Everything AI finds, reads or writes needs a source and a second check; what each AI call does today and which gaps are open.
---

**User:** "Anything that's AI, we have to have some provenance in place to make sure that we're double-checking it." Also: "we have to double and triple-check to make sure that everything is accurate if we're doing AI searches... we need the source, the links", and "We got to make sure that we're not pulling wrong rates, or at least assign dates to them."

Checked in code on December 27, 2026:

| AI step | Source and date shown | Second check |
|---|---|---|
| Daycare prices (`daycarePosted.ts`) | page link, page's dates, day read | code finds it on the page, then a second model |
| Listing status and price rechecks (`listingStatus.ts`) | link, day checked | a new status or price needs a second model; a disagreement changes nothing |
| First full listing read (`listingSnapshot.ts`) | link, day checked, labeled as the seller's claims | link must name this address; an active listing is asked of a second data source. Remarks and facts are one reading |
| Recorded documents (`recorderDocIngest.ts`, `documentFigures.ts`) | document number and link | amount, rate, dates and names must be in the document's words, or a second model must agree; otherwise blank |
| Zoning applications (`zoningCases/`) | link to the filing | a scanned name needs a known list, contact line or email to confirm it |
| News stories (`newsSearch.ts`) | links, report date | link must come from the search; City records win where they match. The summary is one reading |
| News one-liner, and crime, transit and mortgage header lines | the section's own data | every number must be in the data; wording rules |
| Report assistant (`reportAssistant.ts`) | names the report field | outside links must open and be government pages (`chatLinks.ts`). Its figures are not checked |
| Insight Report (`routes.ts`) | one general source line | length and wording only. **Open: figures are not traced and statements do not link to records** |

The crime, transit and mortgage lines are shown in section headers through `scanBuilder.tsx`; they are not leftovers.
