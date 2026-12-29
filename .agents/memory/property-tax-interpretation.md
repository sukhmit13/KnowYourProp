---
name: Property tax interpretation
description: Guardrails for presenting Cook County bills, assessment levels, and property-tax ratios.
---

Treat only a bill with both installments as a complete tax year. A first-installment-only year has no meaningful year-over-year full-bill change. State the 55% statutory advance relationship only when the actual installment divided by the prior complete bill confirms it.

**Why:** A screenshot-based tax design treated a first installment as the headline and mistook a Chicago zoning code for evidence of a residential assessment level. The example parcel's actual assessor class was commercial, so assuming 10% would overstate its assessor-implied market value by 2.5×.

**How to apply:** Use the latest complete Treasurer bill for annual totals and clearly distinguish part-billed years. Use an actual Assessor class to infer the assessment level; if the class has a special/incentive or unknown rate, omit the implied value and bill-to-value ratio. Label differing tax years in the operands and never imply that this ratio is the buyer's future sale-price rate. Do not infer occupancy or exemption eligibility from zoning alone.

If a cached summary year conflicts with dated, itemized installment history, do not relabel the detailed bill to match the summary.

**Why:** A cached headline year was one year ahead of the detailed paid-bill rows while repeating their annual amount. Treating the headline as authoritative would have presented a prior-year bill as a new-year liability.

**How to apply:** Prefer the explicit year attached to the complete installment record, disclose the inconsistency, and retain the source retrieval date. A lookup link is not evidence that a new bill PDF was reviewed.

Separate a historical tax-sale event from current redemption status and ordinary bill delinquency. Match by exact PIN and tax year; the auction calendar year is a separate field.

**Why:** The Treasurer's official annual sale-result lists expressly include sales later paid or vacated. The Clerk distinguishes sold taxes from open taxes and forfeited taxes that were offered but not sold. A historical sale is not proof of an outstanding lien or transfer of property ownership.

**How to apply:** Use Treasurer sale records to establish a sale occurred, and Clerk redemption evidence to establish its current disposition. Preserve affirmative historical sale evidence when a later page omits its warning; omission does not establish redemption or undo the sale. Preserve unknown when a source is unavailable; absence from a partial results list does not prove no sale. Never infer a completed sale merely from delinquency, eligibility, or generic scavenger-sale language.

The Treasurer can display a parcel-specific sold-tax warning and its tax-year list directly in the payment overview, not under a separate sold-taxes heading.

**Why:** Live county results contained an explicit sale warning that the app's existing section-based detector missed, while an adjoining PIN displayed only a warning about a possible future sale.

**How to apply:** Inspect the actual parcel warning, normalize line breaks and spacing, and retain its identified tax years. Require affirmative sale evidence; navigation links and conditional language about what happens if taxes are sold do not establish a sale. The warning alone does not establish redemption disposition.

When property-tax amounts are zero, establish a supported exemption explanation rather than assuming either a paid bill or a retrieval failure. Distinguish zero billed, zero due, and unknown installment placeholders.

**Why:** The user said, “if the property taxes are zero we need to establish a non-profit check or any other check that results in property tax exemption.”

**How to apply:** Prefer exact-PIN, same-tax-year county exemption records over owner-name inference. Nonprofit federal status does not itself establish a parcel exemption; preserve historical exemption years separately from newer commercial assessments and buyer liability. Cook County’s exempt-parcel register starts with TY2022, can be provisional, and does not publish the legal exemption basis. Neither missing matches nor historical EX status prove the current owner’s tax treatment.
## Appeal count ("8 of 10 Assessed Lower")

- The figures come from `nearestFacts` in `shared/appealComps.ts`, worked out from the list the server found. Never type one or have AI write one. Homes assessed higher stay in the count.
- Same County class, Assessor neighborhood and size (15%), always. The search starts at a quarter mile and 15 years of age, and widens to 40 years, then half a mile, only when it has fewer than ten.
- The page shows counts, not which homes they are. The server takes the PINs off. The named comps belong in an appeal packet (`findAppealComps` with `full`).
- `appealAdvice` picks the wording: 60% or more lower (of at least eight) is "We recommend filing an appeal", one or more is "An appeal is worth a shot", none needs other proof. Big recent work or a purchase above the County's value holds it to "worth a shot".
- Past results come only from `shared/appealOutcomes.ts`, counted from every matching 2024 and 2025 Chicago appeal. Show both offices, the years, the number of appeals and the savings range. Say "past wins", never "your chance". When a tax year closes, rebuild with `scripts/appeal_outcomes.py`.
- A lot with two buildings is compared by both added together, may match other two-building lots, and carries a caveat.
- Do not add a button for an appeal packet until there is a packet to buy.
- The Board's appeal data writes classes with five digits for 2022 and 2023 ("21100" for 2-11). Counting by class there needs the first three digits. A plain class filter makes those years look empty.
- Savings are a range, low to high: the 10th to 90th percentile cut among past Board winners with a similar gap above the median (`pastCuts`), times the bill before exemptions. Always show both ends. "If taxed like those homes" shows only when there are fewer than ten homes, so there is no range.
- Say what winning at the Assessor, the Board of Review and PTAB means wherever past wins are shown. The past wins do not cover PTAB or Certificates of Error.
