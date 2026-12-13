---
name: Incentives and purchase purpose
description: The user's distinction between current primary-residence acquisition and possible future rental of a condo
---

A primary-residence condo purchase does not mean the owner will never rent it out. Keep CHA Opportunity Area information relevant when geographically supported, with an explanation that it may matter for a future Housing Choice Voucher rental, not as an owner-occupant purchase subsidy.

**Why:** The user specifically described an owner relocating for work, retaining the condo and potentially renting to a Section 8 household while deciding whether to return.

**How to apply:** Do not globally suppress rental-related context just because the questionnaire says primary residence. Screen each program's actual purpose. LIHTC and its QCT/DDA basis benefits concern qualifying affordable rental projects; neither multifamily zoning nor later renting one condo establishes eligibility. Do not imply that larger size alone establishes eligibility either.

The user wants HomeGrown to explain the applicable zone, AMI, household income caps, and the questions “Can I rent?” and “What happens to my down payment assistance if I sell before the 5 years is up?”

**Why:** The user asked for a plain-language eligibility summary and confirmed that monthly forgiveness is essentially prorated.

**How to apply:** Distinguish geographic qualification, household income and administrator approval; explain remaining-balance recapture for an early sale or move-out rather than calling the grant unconditionally free money.

For individual condo units (regardless of buyer role such as investor/developer), Difficult Development Area (DDA) and Transit-Oriented Development (TOD) do not apply; keep Chicago Housing Authority (CHA) Opportunity Area applicable in case the owner rents the unit.

**Why:** The user stated that DDA and TOD do not apply to an individual condo unit while CHA could apply if the owner decides to rent.

**How to apply:** Screen `dda` and `tod` as Not Applicable (`state: 3`) whenever `isCondo` is true (including class 299) across both server incentive checks and client location-incentive cards, while keeping `cha-opportunity` eligible.
