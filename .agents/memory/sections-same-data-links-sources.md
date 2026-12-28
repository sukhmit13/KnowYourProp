# Every section: same data, links, one source line

- A section may be left out when it does not apply to a property type. A section that is shown has the same full data in every report.
- Every address, business and comp is a link (`shared/mapLink.ts`, `MapLink.tsx`). Rentals and sales also get a search for the listing. The printed PDF keeps the links and prints names and addresses in full.
- Every section ends with its sources and one line on how often they update (`shared/updateNotes.ts`, shown by `AccordionSection`). Change the line when a timer in `server/` changes.
- Counts are never shown alone: say what is counted and list the records behind it.
- Special districts: say what the district is, then the rule, then what it means for this lot (`districtIntro` in `shared/lotRules.ts`).
- All rail stations within 2 miles get riders, rank and change (`StationRiders.tsx`).
