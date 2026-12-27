---
name: Nearby activity merge
description: How News, Nearby Construction and New Businesses divide nearby activity; Corridor Intelligence was folded into them on December 27, 2026.
---

**User (December 2026):** likes the data in News, Corridor Intelligence and Nearby Development & Construction, but sees "a lot of potential overlap". Wants it streamlined to "the most pertinent info for each project or for each address between all the datasets". The idea is "to understand what's happening on major corridors nearby", and the other nearby construction is the single-family and multifamily work in the neighborhood that is not on a major corridor. For news, wants articles read and summarized with a takeaway; "at the very least, we could use that for the insight report".

## Proposed, not approved
- Two sections instead of three. **Nearby Projects:** one row per address, joining permits, Plan Commission, zoning board cases and articles about it; grouped "On main streets" and "On side streets". **In the News:** this property first, then the neighborhood; a story about a listed project sits on that project's row.
- Business openings stay in New License Issuances Nearby, with only a count and link here.
- News: read the article, keep a short summary with its link, once per article and shared. Paywalled or refusing sites stay headline and link; never work around a block, never store or show the article text.

## Found in the code (December 26, 2026; not fixed)
- News takeaways use headlines and RSS snippets only. No article body is read.
- A failed news search shows "No news coverage names this property."
- Momentum is 20 + 15 per article, capped at 100, but is labeled "vs. Chicago community areas". It compares nothing: remove it.
- If AI extraction fails, every neighborhood story counts as culture and the page says there is no development coverage.
- `categorizePermit`: "6-UNIT RESIDENTIAL BUILDING" reads as single-family; "THREE UNIT", "2-FLAT" and "APARTMENTS" read as commercial.
- Permits are listed one per permit, not per project, and "permitted units" adds every permit, so a project can count twice.
- Only new construction is read. Major renovations and demolitions never appear.
- The same new-construction permits show in Corridor and Development. Zoning board cases use 1 mile in one and the whole ward in the other. Corridor's licenses repeat New License Issuances.
- Main streets are a hand-typed list of 43 with boxes; a name match ignores the box (9500 S Western). Look for a City street-class dataset.
- Corridor articles are capped at 12 across all corridors before duplicates are removed.

## User's response (December 26, 2026)
- "I kind of think combining everything was not the right play. That's the whole purpose of the insight report." Keep sections apart where each answers a different question; the Insight Report connects them.
- Asked where new businesses belong, since "Corridor Intelligence" reads as if it covers them too, and what is easiest to communicate to a user.
- Not happy with the momentum score: feeds overlap and different publications may cover the same topic. What matters is reading the articles, extracting the trends and connecting them to the use of the property or space.
- Does not like the name "Proximity"; wants that section looked at too.

## Zoning applications (checked December 26, 2026; not built)
- **User:** nearby construction must also show proposed projects and zoning applications, as good and as quick as the sites that track them.
- Nearby Development reads Plan Commission pages, Zoning Board agendas, permits and news. It does not read the City Clerk's rezoning filings, although Zoning History already keeps them (`server/zoningCases`): 702 pending, 664 with coordinates, 569 with from/to zones, 358 with the applicant's own statement.
- The Clerk listed 370 zoning reclassification records for 2026. Its newest was introduced December 22 and was already in the list on December 26.
- The kept list is only rechecked every 14 days (`DEFAULT_DAYS` in `zoningCases/refresh.ts`). A daily check of the current year is 4 pages.
- "Pending" includes old filings that never got a vote. Show the filing date and do not present them as active.

## Nearby Construction (built December 26, 2026)
- **User:** "Then we just have commercial, residential, and proposed subsections." Main Streets is a tag on a project, not a section.
- `/api/nearby-projects` (`server/nearbyProjects.ts`, shapes and counts in `shared/nearbyProjects.ts`): one entry per address, at its furthest stage. Sources: City permits (new, wrecking, home-count changes, renovations of $1M+), Clerk rezonings (current year checked daily), Plan Commission, Zoning Board.
- A plan joins a permit only if the permit came later. The City's permit status decides active, finished or stalled; age never does.
- The City's `residential_unit_change` beats wording. It is a net change, filled from 2024, and blank for the newest months. "2 homes to 1" shows only when the wording states both and agrees with the City.
- Main streets come from the City's street classes (`server/mainStreets.ts`), not the hand-typed list, which is only a fallback.
- Alderperson-filed map changes, denied or withdrawn cases and teardowns with no plan sit in closed lists.
- Development News stays here, and Corridor Intelligence stays as a section, only until In the News is rebuilt. Next: New Businesses Nearby, What's Nearby (Proximity), In the News, then Project Use Analysis.

## New Businesses Nearby (built December 26, 2026)
- **User:** "renewals in the same location do not mean new businesses nearby"; a business replacing another must be tracked "separately, so we have both numbers to work from." Also wants the rise in businesses for the neighborhood and "the main corridors", pre- and post-COVID, the trend "over the last couple of years", and "the types of businesses coming to that area".
- `/api/new-businesses` (`server/newBusinesses.ts`, shapes in `shared/newBusinesses.ts`). Two City license queries per address, kept a day for everyone. Unlike the old section it reads renewals, so an older business is never called new.
- New = first license of that account or name at that address. Then: **new location** (nobody else licensed there in the two years before), **replaced** (same suite, or the earlier license ended, or the only other business there is the same type and took out nothing since; offices and workshops excepted), **shared address** (others still licensed, so it cannot be told).
- A license counts as ended six months after it runs out: 6.6% of renewals come later than that, 12.8% come over 90 days late.
- `neighborhood_businesses.json`: the whole city once a week, by community area (77, official) and by the neighborhoods inside each (98-neighborhood City map, "approximate and names are not official"). The two maps line up; parts add up to the whole. A name on both maps covers different ground, so the leftover part is "Rest of West Town", never "West Town".
- **User:** "we can say, 'Okay, West Town is growing,' but if it's mainly Wicker that's growing within West Town versus Ukrainian Village, we need to have those numbers for reference". Other sections still show only one level.
- Corridor Intelligence still uses the old nine-type license lookup until it is retired in the News step, so its license numbers differ.

## City boundary maps (automatic since December 26, 2026)
- `server/cityMaps.ts`: community areas, neighborhoods and wards monthly, TIF districts weekly, from the City Data Portal's free API. The saved TIF copy had 8 districts the City no longer lists; it was only a fallback, the map itself was already read daily.
- **User:** any data still saved as a file goes to automatic updates "through City Data Portal or County Data Portal APIs. Free API is obviously preferred, as long as it's accurate and fast."
- Still saved by hand: `chicago_zcta.geojson` (Census, once a decade), `chicago_adu_zones.geojson` (nothing reads it), `chicago_zoning.geojson` (only used when the City's live zoning map does not answer), and `community_areas.geojson`, which is really an old grocery list read only by a script.

## What's Nearby (was Proximity, rebuilt December 26, 2026)
- `server/placesNearby.ts`: closest supermarket (USDA), park (Park District), library and bike route (City), hospital with its own emergency department (Medicare's quarterly certification file) and college (U.S. Department of Education). One citywide list, refreshed weekly, so a report makes no outside request for it.
- Medicare's other hospital list refuses automated requests from the server and still shows closed hospitals as open. Do not use it.
- `fetchSurroundings` in `server/pinResolver.ts`: the Assessor's yearly record. Only items with no better source are read from it, each shown with its own year. Its parks, hospitals and universities are from 2021 and are not used.
- `server/vacantBuildings.ts`: 311 vacant building reports, inspectors' notices, and lender fines. The old lookup read only the lender fines. A 311 report is a complaint, never a confirmed vacancy.

## In the News: what publishers allow (checked December 26, 2026; nothing built yet)
- **User:** "for every report, maybe that's the one place where we do an actual summary of all articles." The takeaway says what the coverage means for this location and for the chosen use, such as news of a cafe opening near a planned cafe. It must be cost-effective, and sections must load in parallel.
- Planned: read each article once and share the summary; one short takeaway per report. Check only the few stories that matter to the use against City licenses.
- **Google News feed:** its own notice allows only "personal, non-commercial use" and prohibits any other use. The whole property search, and the Crain's, Tribune, Sun-Times and most neighborhood headlines, come through it.
- **Block Club:** terms bar any "robot, spider, scraper, or other automated" access. robots.txt blocks ClaudeBot, Claude-User and Claude-SearchBot.
- **What Now:** terms bar automated collection, including to "ground" AI. Sharing links and brief quotes with credit is allowed.
- **Chicago YIMBY:** terms bar "data mining, robots or similar data gathering".
- **Urbanize:** commercial use needs written permission (info@urbanize.city).
- **Eater Chicago:** robots.txt blocks Claude's crawlers. **The Real Deal:** refuses the server (403).
- So no publisher feed checked may be read by AI without permission, even where the feed carries the full article. Do not send article text from these feeds to a model.
- Waiting on the owner: use the AI provider's own web search with citations, shared per neighborhood, in place of Google News; and ask publishers for permission.

## In the News: search test (built December 26, 2026; not run with the real AI yet)
- `npx tsx scripts/news_search_test.ts` in the Replit Shell compares three fresh runs at four addresses: stories, repeats, time, cost. Stops near $8. Nothing on the site uses it. Logic: `server/newsSearch.ts`.
- One search per City neighborhood (shareable) and one per property, which also searches the names of businesses licensed there. That is how a story that never gives the address can still be found.
- A property uses its City neighborhood plus any within 400 feet. Stories with an address are ordered by measured distance; those over 3 miles away are left out.
- A story needs a date and a link the search really returned. A failed or partial search is "not checked", never "no news". A takeaway with a number not in its facts is refused.
- **Bugs in the live section:** story cards use the small neighborhood name without "Chicago", so East Village returns New York restaurants, while the count uses the community area. "chicago avenue" as a West Town alias pulls in Evanston.
- City licenses confirm openings, not closings: a closed business can keep a renewed license for two years.
- Publisher permission is still to be asked before launch.

## Corridor Intelligence folded in (December 27, 2026)
- **User:** "let's roll corridor intelligence into other sections, but highlight that it's on a major corridor", with a way to pick out what is going on there. Everything it listed was already in Nearby Construction and New Businesses: 26 of 26 records at 522 N Claremont.
- `client/src/components/report/CorridorFilter.tsx`: one tag ("Major corridor · Grand Ave") and one filter (Everywhere, On a major corridor, then each street with its count), used by Nearby Construction, New Businesses and In the News. `mainStreet` comes from `server/mainStreets.ts`; `server/corridors.ts` holds the named-street fallback.
- The filter narrows lists and counts, never the matching of articles to projects: an article about a hidden project must not look like one the City has no record of. By Year and the neighborhood table in New Businesses stay unfiltered and say their own scope.
- Removed: the section, its hook, `/api/corridor-news`, `developmentPipeline.ts` and the nine-type license lookup. Saved orders drop the old id on their own.

## The same information in more than one place (reviewed December 27, 2026; nothing below was cut)
- The full list of professionals on this building's permits is in Permits & Violations and again in Professional Record. The user has said a name repeating is fine; the whole list twice is the open question.
- Zoning Board cases: Zoning lists decisions on the same use, citywide and nearest first; Nearby Construction lists cases within a mile. Different questions, but one case can be in both.
- Homes allowed and lot limits: Zoning ("What you can build") and Development Potential.
- Daycare centers: Schools & Childcare and, for a daycare use, Competitors.
