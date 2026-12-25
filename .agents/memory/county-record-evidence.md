---
name: County record evidence
description: Evidence boundaries for Cook County parcel facts, unit layouts, and commercial assessor valuation inputs.
---

Treat observed parcel and structure fields as the county record, but isolate commercial NOI, cap rate, vacancy, income, and expense figures as assessor valuation-model inputs rather than property operating results. Never display the assessor's derived investment rating as a property-quality score.

**Why:** Presenting model assumptions beside observed building facts at equal weight makes them easy to misread as actual performance or market evidence.

**How to apply:** Keep modelled figures in a visibly distinct panel with explicit epistemic labels. For residential units, never infer a split without a recorded unit count or show guessed layouts; show only recorded counts. Prefer a recorded commercial unit mix whenever available.

Condo-specific assessor facts belong in the standalone County Record section, not exclusively in Property Overview.

**Why:** The user expects the dedicated Cook County section to be the complete home for recorded condo details; Overview should not be the only place to find them.

**How to apply:** When adding or moving condo fields, ensure the dedicated County Record displays the underlying recorded facts, while keeping Overview optional as a summary.
The unit count comes from `shared/propertyUnits.ts` everywhere (section, calculator, incentives, Insight context): owner-entered number, then a finished permit that starts from the county's count, then the county, then the listing. Never read it from the property class.

**Why:** Guessing from the class put a wrong count into about one in four projections without a listing.
