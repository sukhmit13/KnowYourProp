---
name: HomeGrown Purchase Assistance Program
description: HomeGrown source authority, geographic classification and eligibility interpretation
---

# HomeGrown Purchase Assistance Program

Use published income limits for each AMI band rather than multiplying the
100%-AMI figure indiscriminately.

**Why:** HUD-based published 80% limits can differ from 0.8 times the published
100% limit; that changes the boundary for the maximum grant tier.

**How to apply:** Quote the City's published household-size limits where
available. Do not invent an intermediate band's dollar threshold; distinguish
income-cap eligibility from the program's separate mortgage affordability test.

**Source**: chicago.gov/homegrown  
**Launched**: June 8, 2026  
**Admin**: DOH + two CDFIs (NLS, TRP Lending)  
**Funding**: $21M from Mayor Johnson's Housing & Economic Development Bond (~300–400 buyers)

## Program Mechanics

- **Direct grant** (not a loan) for down payment + closing costs
- Two geographic zones determine the max grant amount:

| Zone | Definition | Max Grant | Income Limit |
|------|-----------|-----------|--------------|
| Zone B | City-mapped Zone B (70%+ families below 80% statewide MFI) | $50,000 | 150% AMI |
| Zone A | City-mapped Zone A, not a default for every other tract | $70,000 | 120% AMI |

- Grant cannot exceed 25% of purchase price
- Buyer must contribute at least 1% from own funds

## Eligibility Gates (for automated check logic)

1. **Property type**: 1–2 unit only (SFH, condo, townhome, 2-flat). NOT eligible: 3–4 unit, ground-up new construction, City land-sale/redevelopment homes.
2. **Buyer**: Must NOT currently own a home. Must occupy as primary residence for 5 years.
3. **Mortgage**: Fixed-rate only (no ARM, interest-only, cash). DTI ≤ 38%. No co-signers.
4. **Education**: HUD-certified homebuyer ed (6–8 hrs in-person/live; self-paced online does NOT count).
5. **City compliance**: Scofflaw check (no unpaid city debts).

## Stacking Rules

- **CANNOT stack** with IHDA subsidy programs OR TaxSmart MCC (both bond-funded — HomeGrown is also bond-funded).
- Other assistance requires administrator confirmation; do not promise a combined maximum based only on geography.
- NHS permits the recapture agreement in second lien position, or third if both a first and second mortgage exist; not fourth or lower.

## Geographic source authority

Use the official zone map linked from the City HomeGrown page. Do not approximate it from FFIEC labels, ACS household distributions or “all other Cook County tracts = Zone A.”

**Why:** The earlier local approximation treated all Cook County tracts as targeted and inferred zones from Census estimates. The actual City tool has an explicit A/B target-area layer; its tract-identification fields also contain blanks, so a tract-label join is not a reliable substitute for spatial matching.

**How to apply:** Match the property's location against the City-designated polygons. Missing, ambiguous or failed responses remain unverified; never default them to A or claim income qualification from location alone.

## Administrators / Contacts

- **NLS (Neighborhood Lending Services)**: nhschicago.org/homegrown
- **TRP Lending LLC**: resurrectionproject.org/homegrown
- **DOH**: see official DOH contact page
- Homebuyers must pick ONE agency (cannot apply to both)

## Repayment source

NHS Chicago's HomeGrown FAQ explicitly says each compliant month forgives 1/60 of the original grant over 60 months. Sale, move-out/leasing, ownership transfer and cash-out refinancing trigger repayment of the remaining balance; HELOCs are also listed among restricted transactions. The signed agreement controls.

**Why:** A five-year occupancy requirement alone does not explain whether an early sale or relocation means repaying the full grant.

**How to apply:** Say “remaining prorated balance,” never automatically “full original grant.” For two-unit properties, do not confuse renting a separate unit with leasing the unit the buyer must occupy.
