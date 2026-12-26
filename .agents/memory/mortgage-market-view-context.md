---
name: Mortgage market view context
description: Why the closed-loan view retains an application-based denial-reasons chart
---

The originated-loan view deliberately retains one application-level denial-reasons chart alongside originated property values. Its scope and year follow the shared control, but its denominator is applications, not originated loans.

**Why:** the supplied mortgage-market target explicitly retains both bar blocks in the default closed-loan view. Originated records do not carry denial reasons, so using the originated breakdown silently removes that chart.

**How to apply:** use the selected scope/year's parent application breakdown for this context chart, keep its application denominator explicit, and never describe it as reasons for denying originated loans.

## Where the figures come from

`server/hmda.ts` reads the federal loan file (FFIEC/CFPB, Cook County) for the newest three years and keeps small counts per tract and community area; labels, shares and order are worked out when an area is asked for. Nothing hard-codes a year: pages use the years in the answer.

- **Rates count closed loans only, by kind.** First mortgages: average. HELOCs and home equity loans: median, because some lenders report hundreds of lines at opening rates near 0.25%, which drags an average down by more than a point in small areas.
- **Left out of every rate:** reverse mortgages (reported as lines of credit) and rates of 0. Second loans used to buy a home are left out of home equity loans; most are 0% down-payment help.
- **"HELOC / Equity" lender list:** loans behind a first mortgage plus lines of credit on homes with no other mortgage. Lien position alone missed about a fifth of HELOCs.
- **Why the old figures were off:** the 2025 script wrote zeros for FHA and home equity by lender, and averaged rates over denied and purchased loans.
