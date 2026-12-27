# Rules the report states need their official source

- Any zoning or building rule shown must link to the government page or ordinance it was read on. Check the rule for the reader; do not tell them to go and ask. A rule that could not be read is not shown as fact.
- The rules live in `shared/lotRules.ts`: the Predominance of the Block (606) District, the Pilsen Multi-Unit Preservation District, the RS-3 two-flat rule (17-2-0303-B) and accessory dwelling units. Each carries its City Clerk record.
- Ordinance text is scanned. Text extraction drops strike-through and underline, so read the page images before relying on amended wording. Several ADU limits still quoted online (700 sq ft, neighbor notice) were repealed in 2025.
- `server/blockFacts.ts` counts one side of a block from county records. An answer must survive one lot being recorded wrongly, otherwise it reads "Too close to call".
- The City ADU application file holds applicant names. Request only the street number, status, count and date.
- The demolition fee and tenants' right to buy end after December 31, 2029 unless extended (`PILOTS_END`).
- A coach house is a zoning right, not an incentive. It belongs in Development Potential.
- Not confirmed: whether basement space counts toward the floor-area ratio.
