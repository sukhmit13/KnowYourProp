# New houses near transit in Community Preservation Areas

Zoning code 17-2-0303-B.3 and B.4 and 17-3-0307, passed as SO2022-2000 in July 2022, read in the code current through September 29, 2026.

- Reaches RT, RM, B and C districts, only where the lot is both in a Community Preservation Area (the ARO layer) and near transit (the City's transit-served layers). RS districts are not covered.
- A new single-family house is prohibited unless nothing larger fits. In RT "larger" is a two-flat. In RM, B and C a building of 3 or more units comes first, then a two-flat, then a house, so a new two-flat can be prohibited too.
- "Fits" is worked out from lot size and the minimum lot area per unit. Height, parking and setbacks can still stop a larger building. That is not worked out.
- It is about new ones. A house already standing can stay.
- Code: `newHomeRule` in `shared/lotRules.ts`, finished in `settleByBlock`. It is also a row in Special District Rules, so the Insight Report evidence has it with no use picked.
- Compare page: not worked out there; it shows the condition in words.
