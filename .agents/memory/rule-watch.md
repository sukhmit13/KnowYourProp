# Keeping typed-in rules current

- `shared/ruleBook.ts` lists every rule the site states by hand: code sections, official source, and the day it was last read (`checked`).
- `server/ruleWatch.ts` copies every "MUNICIPAL CODE AMENDMENTS" record from the City Clerk once a day (about 600 records, 6 small calls). The Clerk's API refuses compound filters, so dates are tested in code. In December 2026, 0 of 110 code changes found by text search lacked that category.
- A passed ordinance newer than `checked` that names a rule's section is flagged: on the owner's Rule Updates page, in the report section it affects, and in the Insight Report evidence. Whole-title cleanups go to the owner only.
- A flag never changes a rule. Many ordinances are scans, and struck-out text reads as live text, so read the PAGE IMAGE, fix the rule, then move `checked` forward.
- Rules set outside the City Council have a `recheckBy` date instead.
- `shared/ruleBook.test.ts` fails when a rule file cites a zoning section or ordinance the rule book does not watch.
- Titles can omit what a text changes. "Other Zoning & Building Changes Passed" on the same page lists those.
- TOD streets are matched by street number in `shared/specialDistricts.ts` because the City map does not draw them. N Ravenswood and N Western have only the text change; when O2026-0026239 or O2026-0026261 passes, set `waiting: false`.
- Transit extra units (SO2022-2000) need a Type 1 map change or planned development. Never present them as as-of-right.
- Affordable units (2-44-085): no fee amounts are shown because the City's current fee table could not be read.
- Library of Congress and Chicago Public Library fire insurance maps have no link to a single address. There is no official City list of neighborhood groups.

**Lease rules and fees (`shared/rentalRules.ts`).** Sources: the City's landlord and tenant ordinance (Municipal Code 5-12, with the City Clerk's ordinance record for each change), the State's rental fee law (765 ILCS 705/35) and the State's Safer Homes page. Each rule gives the tenant's side and the landlord's side. The City rules are watched daily (`rent-city`) and the State's by a recheck date (`rent-state`). A flag shows a rule changed; a person still reads the new text and updates the rule. The Insight Report skill takes lease rules only from this section, never from its own typed copy.

