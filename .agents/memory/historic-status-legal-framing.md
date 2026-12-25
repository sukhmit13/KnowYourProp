---
name: Historic status sources and legal framing
description: Where historic status comes from, how a building is matched to a property, and what each City list does and does not mean.
---

`server/historicStatus.ts` is the only lookup. The report, Compare, print, incentives and Insight Report all use its answer. It reads four separate City lists live: Chicago Landmarks, landmark districts and the National Register (City zoning map layers 5, 6 and 8) and the Historic Resources Survey (Data Portal 2u8t-236p). A list that fails is "unknown", never "no".

An outline counts only when it covers the property's own lot, or the City's record names the address. Nearest-building matching is wrong: neighbors' outlines are drawn up to about a third over the lot line, and an address point often sits in the street.

A survey color is a rating, not a designation. COLOR_ID is Orange 1, Red 2, Yellow 3, Yellow-Green 4, Green 5, Blue 6. CLASS_ID is building, site, structure or object, not a kind of landmark. The City's file covers red and orange buildings with few exceptions.

The demolition delay (Municipal Code 14A-4-407.6) is up to 90 days, for red and orange buildings only. It does not apply to a Chicago Landmark or a building in a landmark district; the City reviews those permits instead.

The map does not say whether a building contributes to its district. Class L and the federal and Illinois credits are decided in the incentives section, not here.

**Why:** The old lookup used uploaded copies missing about a dozen districts, checked the landmark list only when the survey found nothing, and used a City web page (webapps1.chicago.gov) that refuses automated visits, which read as "not found".
