---
name: Tax sale history
description: Where past tax sales and their outcomes come from, why the list does not refresh itself, and what must not be claimed
---

Tax Sale History (Property Taxes section) reads `server/data/tax_sales.txt.gz`, packed by `scripts/pack_tax_sales.ts` from the Cook County Clerk's 20-year delinquent file, by the positions in the Clerk's own field descriptions.

- **It does not refresh itself.** The Clerk's site refuses automated visits, so do not try to fetch it from the server. A person downloads the file and the script packs it. The copy posted on December 28, 2026 was still dated May 1, 2025, though the page says monthly. The section always shows the list's date.
- **Never commit the packed file.** The repository is public and the file lists 131,630 properties with tax trouble. It is in `.gitignore` and is placed in `server/data` by hand; without it the section stays hidden.
- **Outcomes:** 0 sold, 1 redeemed, 2 deeded, 3 vacated. The date is the sale month while a sale is open, otherwise the month it ended. Paid back, deeded and canceled do not go stale; "not paid back" does, so it always carries the list's date.
- **Year:** for an annual sale it is the tax year that was sold, not the year of the auction. For a scavenger sale it is the sale's own year, with the run of tax years beside it.
- **Check made:** 42,082 properties for tax year 2021 and 12,643 for 2022, close to the 41,950 and 12,699 published elsewhere from the Treasurer's results. Earlier years were not cross-checked.
- **Not in the file:** owner names, addresses, the price paid at a sale, and anything after tax year 2022. A newer sale shows only if the Treasurer's live page reports it.
- Never say a tax sale transferred the property. Only "Tax deed issued" is evidence of that step.
- `/api/discovery/searched-taxes` (owner only) lists searched properties whose saved Treasurer record shows a past-due balance or a tax sale. It holds properties, not who searched. Never add searcher details or the mailing name to it.
- A file that cannot be read returns null and hides the section; it is never shown as "no tax sale".
