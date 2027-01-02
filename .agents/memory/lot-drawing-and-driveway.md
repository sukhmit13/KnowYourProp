---
name: Lot drawing and driveway check
description: How the site plan, side distances, room to add on and street driveway are worked out.
---

- City lot lines and County building outlines can sit a foot or two apart. When the outline crosses one side line by under 3 ft, that side is 0 and the other is lot width minus building width. At 3 ft or more the sides are "not clear".
- Every distance on the site plan and photo has a measuring line, a label and "~". `lotPlanSvg` is the one drawing for the page and the Insight Report.
- No dataset lists street driveways. Tried and ruled out on January 2, 2027: the City's curb map (it draws straight past driveways), the County's building record (garage fields only) and the County's planimetry map (it covers driveways off county highways only). Don't try them again. Two AI readings of the newest County aerial photo are matched with the listing. Tested by eye-reading 23 real lots on January 2, 2027: a photo at 3 dots a foot missed a shaded driveway, so the reader gets an enlarged crop and the width of each side strip. No false yes in either round.
- One "yes" beside one "unclear" counts only when the listing says so too.
- Projected tax at a price (`buyerTax.ts`) uses the property's own rate from its last full bill, and shows nothing when a piece is missing.
