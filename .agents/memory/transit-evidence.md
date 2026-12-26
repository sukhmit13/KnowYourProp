---
name: Transit and street traffic evidence
description: How traffic counts, bus routes, ridership changes and walk times are worked out, and what was wrong before.
---

- **Traffic counts are per direction.** The City's file (gc7y-n4xa) has one row per direction of a street. A street's total is both rows added. Pair by road name, opposite direction and matching end points; segment id signs do not pair them. When only one side is counted, say so. Rank only against streets counted the same way.
- Each daily row is already a 30-day average from traffic and speed cameras. It is not a live count.
- Distance is to the street line, not the middle of the block. No counted street within three quarters of a mile is an answer; a failed lookup is a different message.
- A yearly average needs at least 180 days on every side. 2022 began in July.
- **Every bus route at a stop is kept.** An earlier version kept three per stop, which dropped routes at busy corners. The saved list is `transit-stops-v2`; change the name if the stop format changes.
- Route numbers can start with a letter (J14, N5, X49). Use `busRouteNumber`.
- Metra stops with no scheduled train are left out.
- Ridership change compares the same calendar months two years apart and needs nine shared months. A closed month is a gap, never zero.
- Walk times are estimates from straight-line distance, shown with "~".
- Metra line ridership is still an uploaded file. The regional agency moved its data to datahub.nita.illinois.gov. That site refuses automated visits (403, checked December 26, 2026), so do not build a refresh on it. A newer file has to be downloaded by a person. The report states the month the numbers run through.
- Not included yet: South Shore Line (Hegewisch) and Pace buses.
