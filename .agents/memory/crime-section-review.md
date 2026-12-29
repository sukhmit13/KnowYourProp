---
name: Safety & Crime
description: How the crime figures are made, and the mistakes they replaced (rebuilt December 26, 2026).
---

`server/crime.ts` makes every figure. `shared/crime.ts` is the shape; `CrimeSection.tsx` shows it.

- **Around an address:** one request for every report within a quarter mile (`x2n5-8w5q`, one rolling year). All types are counted.
- **On this block:** matched by block name, not distance. The City publishes "028XX W WALNUT ST" and moves the map point, so the old 250-foot circle was a guess. The City also mixes capitals in block names, so an exact-text query undercounts.
- **Violent / property:** by FBI code, never by type name. Violent: 01A, 02, 03, 04A, 04B. Property: 05, 06, 07, 09. Simple assault and battery (08A, 08B) are neither and show as "other".
- **Community areas:** kept list `crime_by_area.json`, 14 days. Latest 12 finished months and the same months of every year from 2019. Rates use the newest Census five-year population in `community_profile.json`.
- A failed lookup answers 503 and the page says it could not be checked. It never shows zero.
- No green or red for a rate, and never "safer than X%": no authority publishes a cut-off. Say "lower than X% of community areas".
- Saved reports with the old figures (`crimesByType`, `cityMedianCount`) and old AI headlines (no `sourceVersion: 3`) are looked up again.

What was wrong before: only the ten commonest types were asked for, so homicides, robberies and sexual assaults often vanished; everything not on the violent list was called property, narcotics and weapons included; simple battery counted as violent; the ranking used last calendar year; failures showed as zero.

- **Transit (December 29, 2026):** stations, platforms and trains, plus "CTA BUS STOP" and "CTA BUS" within a quarter mile. The City gives a block, never a stop or a route. Only 72% of bus stop reports have one clearly closest corner, so reports are listed by block and never pinned to a stop. The comparison counts the same quarter mile around every Chicago bus stop. Counts only: no current riders by bus stop. There is no separate Metra label.
