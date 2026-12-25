---
name: Incentive sources
description: Which official map or list answers each location incentive, and traps in those sources.
---

Checked December 25, 2026. Every lookup answers yes, no or unknown. Unknown is never shown as no.

- **NOF:** the City's priority and eligible corridor layers, the ones its own lookup app uses. The older "NOF eligible areas" layer is low-income census blocks, not the program boundary.
- **SBIF:** a district takes part if it is on the City's SBIF map layer or on SomerCor's rollout calendar. The map layer leaves out Near North, North Pullman, Lake Calumet and Cortland/Chicago River, which are on the calendar. Match whole names; `CALENDAR_NAMES` in `server/sbif.ts` maps the calendar's short names.
- **SBIF months:** read daily from the calendar at somercor.com/sbif, which posts about 12 months, five districts a month. Never type these dates in.
- **MMRP:** the City's 11-area ArcGIS layer. The open-data file with the same name is from October 2013 and has 13 different areas.
- **CHA Mobility Areas:** the authority's own layer covers all 77 community areas, so being on the map means nothing. Read `Mobility_Area_CURRENT___ORIGINA` (42 areas, the field the map draws). The `PROJECTED` fields are not in force.
- **TaxSmart:** open citywide. The City's target area list is a PDF with no map layer, so the card gives the census tract and both sets of limits instead of deciding.
- **Class 7a/7b:** a TIF, Empowerment Zone or Enterprise Community points to the area rule being met. Other designations exist, so none found is something to confirm, not a no.
- **Dates:** put them in `shared/incentiveDates.ts` or a `dates` list in `incentives-config.json` with a last day. They stop showing by themselves.
- **CDG:** one rule in `shared/cdg.ts` feeds the badge, card and printing.

## Application cycles (checked December 25, 2026)
Dates live in `shared/incentiveDates.ts` (hand-built cards) and in `dates` / `applicationAvailability` in `server/data/incentives-config.json`. Each has an `until` day, so it stops showing by itself.
- **HomeGrown:** closed, at capacity, no waitlist (City, NHS Chicago, The Resurrection Project). While closed, the Insight Report must not count it in the purchase budget. Remove `applicationAvailability` when it reopens.
- **Opportunity Zones:** Illinois DCEO's FAQ says new first-round investment stops December 31, 2026. An earlier version of the site wrongly said 2028, which is when the zones themselves end. Both rounds are read live from HUD's maps.
- **CCSA:** quarterly, 2027 deadlines Feb 19, May 21, Aug 20, Nov 19. **Adopt-A-Landmark:** City says spring 2027. **R3:** last round closed March 6, 2026.
- **NMTC:** the project does not apply; CDEs do. **Solar for All:** an Approved Vendor applies.
- **To confirm:** whether the County Board ended Class 7a on June 1, 2026 (Legistar file 24-3623). One news report says a committee approved it. The Assessor still had a 7a application dated January 2026.
