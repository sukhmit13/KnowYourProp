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
