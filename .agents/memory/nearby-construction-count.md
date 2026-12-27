---
name: Nearby construction count
description: One count of building close by, used by every section, and how articles attach to it. December 27, 2026.
---
## The user's direction
- "We just can't have 100 units or 104 units when it's really just 52." 12 against 11 is "not the end of the world".
- A project with an article is highlighted in Nearby Construction. An article may say 50 homes and the permit 24: same project, show both.
- News-only projects never join the total. They get their own line.

## One count (`projectCounts` in `shared/nearbyProjects.ts`)
The section, its header, In the News, Compare, the printed report and the Insight Report all use it. Do not count permits for homes anywhere.

## What makes two records one project (`groupItems` in `server/nearbyProjects.ts`)
1. The same address.
2. A later new-building permit inside the lot outline the City drew for the rezoning, up to one acre. Zoning cases and permits often carry different numbers (526 and 536 N Western Ave).
3. On a larger outline: permits at several addresses, or a first building under 40% of the plan, mean it is going up in parts. Homes already permitted come off the plan. One permit for somewhat fewer homes is the same project after it shrank.
4. An amendment filed while its building is going up (home counts within 10%).
5. Two permits for the same 20 or more homes within 40 feet. Small look-alike buildings side by side are separate buildings; never merge them.
Alderperson map changes never swallow buildings.

## Reading home counts (`shared/projectText.ts`)
- Zoning filings describe what stands as well as what is planned. `plannedHomes` returns only new homes; `standing` ones are shown and not counted.
- "Section 504" is an accessibility law, not 504 homes.
- A revision that states a new total replaces the first permit's count.

## Articles (`buildProjectNews`, `/api/project-news/:id`, `matchNews`)
- Up to 5 searches, one per project, when the owner opens the section. Kept 14 days and shared by address. Same start, retry and sharing rules as In the News.
- News-only needs a newsroom story with an address in range that was not withdrawn. When a City source failed, nothing is called missing from City records.
- A permit is not a finished building: never say when homes will be ready.
