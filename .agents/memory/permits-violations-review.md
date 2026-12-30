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

## Was the permitted work done?
- `workDone()` and `stopOrders()` in `shared/buildingRecords.ts` decide it for the page, the chat and the Insight Report.
- The City's violation file only holds inspections where something was written up. Clean passes are not published, so
  "no inspection on record" never means "not done".
- ACTIVE / INSPECTIONS is what a brand-new permit already says, so it does not show work began. An inspection in the
  PERMIT category does. A complaint visit does not.
- COMPLETE with a CANCELLED or EXPIRED milestone is not complete. Easy permits, signs and elevators carry no status.
- Stop work orders come from violations: four codes, or the inspector's words ("STOP ALL WORK" as well as "STOP WORK").
  The City never records one being lifted, and some are never written up as violations.

## Filed surveys and site plans
- `server/filedPlans.ts` finds the drawing inside rezoning filings and reads it twice; `shared/filedPlan.ts` checks it.
- A filed size beats the map's only when the lot matches the City map or County size, and a building only when it matches
  the County's 2022 outline. A proposed building counts only once the City marks later permitted work complete.
- Surveys sent in with building permits are not online. Only zoning filings are, from about 2010.
- The surveyor (person, company, 035 license) comes from surveys only, never site plans, and goes in the professional record.
  Never save the owner's or client's name, stamps or the drawing itself. The report's View Survey and View Site Plan buttons open the City's own file at
  the page, also when the numbers could not be read or the lot could not be measured. Older files open in the browser;
  the newest ones download.
- Measured December 30, 2026: 28 of 30 random rezoning applications held a survey and 19 a site plan. An application sits at the
  exact address of about 10% of apartment, 8% of commercial, 5% of industrial and 2% of vacant parcels (about 800 sampled of each).
- Zoning Board variation applications need a survey too, but they are filed on paper and no posted copies were found.
