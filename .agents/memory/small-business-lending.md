---
name: Small Business Lending section
description: How the SBA section picks and orders lenders, when it shows, and the traps in the SBA files.
---

- Organized by what the owner needs (space, running the business, buying one). There is no business-type picker. When the
  report has a business use, lenders that financed that kind of business come first and carry a chip.
- `shared/sbaUses.ts` maps each project use to industry (NAICS) codes. Codes were renumbered in 2022, so both versions are listed.
- Shown for business space or a chosen business use (`lendingFits`). For homes, apartment buildings and vacant land it is
  hidden and the SBA list is not asked for.
- A 504 loan is two loans: the bank's (`ThirdPartyLender_Name`, `ThirdPartyDollars`) and the SBA-backed part from a nonprofit (CDC).
- The 7(a) file never says what a loan paid for. "Likely real estate" means 20 years or more and $150,000 or more.
- Lender names are merged by stripping ", National Association", "N.A." and similar only as whole words. Matching "NA"
  without a space before it once turned "Bank of Indiana" into "Bank of India".
- Borrower names and addresses live in `server/data/sba_chicago.json`, which is collected by the server and never committed.
- **7(a) loan matched to a building sale** (`server/sbaPurchases.ts`): same address, and either the buyer is the borrower (closing 60 days
  before to 180 after approval) or a likely-real-estate loan is 70% to 110% of the price (30 before to 120 after). A name at
  another address is not a match. 504 loans are not matched. Say the sale and loan side by side; never that the loan paid for it all.
