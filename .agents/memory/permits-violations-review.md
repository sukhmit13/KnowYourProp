---
name: Permits and violations section
description: How Permits & Violations finds, matches and reads its records (built December 2026), why the old lookup missed some, and measured load times.
---

Built December 25, 2026 in `server/permits.ts`, `shared/buildingRecords.ts` and
`client/src/components/report/BuildingViolations.tsx`.

- **Order of sources (user's choice):** the City's permits first, by PIN and by
  address (the City leaves the PIN blank on more than half), then the Cook County
  Assessor's permits (`6yjf-dfxs`, Chicago from 2020, by PIN) for anything the City
  lacks. In a sample of 2,278 county permit numbers, 48 were not in the City's file.
- **Matching numbers:** compare digits only. Demolitions carry a letter in the City's
  file, and the county drops the leading "100" on 2020 permits. County rows whose
  number is not nine digits are skipped (some hold a cost or a date).
- **The Assessor's "open/closed" is its own paperwork**, never a permit's status.
- **Permit status is the City's**, or "Status not published" when it is blank.
- **User's rule for violations:** a later sale with a recorded mortgage reads as
  "likely resolved"; a cash sale, no sale or a refinance alone leaves it open.
- **Why the old lookup missed records:** the City writes streets differently from how
  people type them (King Dr is "Dr Martin L King Jr"), permits stopped at 15 years,
  only the typed address was searched and never the PIN, violations over five years
  old were treated as not current, and the street type was dropped, so 18th St and
  18th Pl were mixed.
- A failed lookup says it could not be checked. It never reads as "none".
- Hearings (`awqx-tuwv`): the fine repeats on every row of a case, so never add it up.
- **Speed:** the server knows the parcel number about a second before the page does, so
  `server/startAhead.ts` starts the permit, rental-rule and lot-size lookups at that
  moment and the page picks up the same answers. Typical wait after the county record
  arrives, eight addresses, before the section was reviewed / first build / now:
  permits 382 / 854 / 325 ms, rental rules none / 159 / 26 ms. Same answers as before.
- `recent()` in `server/sharedCache.ts` shares one lookup for ten minutes. Everyone who
  joins also learns if a source failed, so an incomplete answer is never saved for others.
- RentCast rental history was asked for twice per new report (before and after the
  parcel was known). Both now read one paid answer.
- Development Potential takes the lot size from the parcel lookup, not the tax result,
  which waits for the bill.
