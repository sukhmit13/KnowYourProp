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
- Typical server time over eight addresses, before and after: first look 195 and
  196 ms; with the parcel's PINs 324 and 680 ms (adds PIN, county, hearings and the
  scofflaw list; the first results stay on screen meanwhile).
