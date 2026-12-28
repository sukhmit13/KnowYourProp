---
name: News coverage takeaway
description: In the News, rebuilt December 26, 2026 - what is searched, why, and the rules that must hold.
---
## The user's direction (December 26, 2026)
- "maybe we just want articles about either West Town or the subneighborhood, and kind of read it and have a major takeaway from that"; development news "is a little bit different".
- Eater, The Infatuation and the like were chosen on purpose: "it's not just about the development. It's also about the restaurants, the bars, the scene, the design, and the culture."
- The old feeds' publications must stay on the list, with comparable ones added.
- Articles that name the searched address matter, above all "a commercial property that failed multiple times in development".

## What is searched (`server/newsReport.ts`)
1. The City's neighborhood, twice: its scene (food, bars, art, design), and what is changing. The community area fills in only the topic that returns fewer than 4 newsroom stories.
2. The property itself, 20 years back, with the businesses licensed there and its City zoning cases as clues. Company names only; a person's name is never sent.
3. Development projects close by are NOT searched here. See nearby-construction-count.md: Nearby Construction searches them and shows each article with its project. This section only points there. Development stories the neighborhood search happens to find, with an address close by, go there too (`news.development`).

## Rules that must hold
- Starts only when the owner opens the section. Printing, shared links and reads never start a search.
- A failed search is "could not be checked", never "no news", and is not kept. Finished answers are kept 14 days and shared by neighborhood or address.
- A story needs a date and a link the search really returned. City home counts and permit years win over an article's.
- Two plans for one site more than a year apart are two stories. Do not merge them.
- The takeaway uses newsroom or City-backed stories only; it is refused for a number not in its facts, general advice, or calling a place "nearby" past half a mile.
- No publisher feed is read and no article text is stored. See nearby-activity-merge.md for what publishers allow.
- Distance is set again for each property, because a search is shared.
- Every paid search logs its cost as `[news] ...`. `npx tsx scripts/news_search_test.ts "address"` prints one address's stories, time and cost. First live run (522 N Claremont Ave, December 26, 2026): 24 s, $0.77, with 3 projects.
- That run also showed: event dates given as report dates, restaurants filed as other openings, a Lincoln Yards story under West Town, "within a mile" said of a place 1.2 miles away, and 536 N Western Ave (9 homes, 0.06 mi) never searched because Grand took all 3 places. `tidy`, `belongs`, `pickLeads` and `takeawayProblems` now guard each one.

- Second live run (December 27, 2026): all five project articles matched City projects. It showed a small project on a side street left in What's Changing, a takeaway about small buildings "relevant to anyone living in" the area, and a bar closed by the City after a shooting listed with ordinary closings. The takeaway now uses only the stories this section shows, and every development story within a mile goes to Nearby Construction.
- The new searches in that run cost $0.04 and $0.12, so allow 20 to 60 cents for five.

- Third live run (December 27, 2026): the takeaway gave the closest story's distance to all six, called a place 1.2 miles away "nearby", and said a cafe "closed" from an October article that only announced it for December. The user confirmed the cafe did close, but the article could not show it. Each place is now checked against its own story, and an old plan is worded with the month it was announced.

- Fourth live run (December 27, 2026): no takeaway. The new checks were too strict and refused true sentences that named two places. Fixed, with a counted one-line backup and the refusal printed in the log. **User:** "All we need is a one-liner, right?" The takeaway is one sentence, in the section header only.

## Retired
Google News and publisher feeds, the podcast list, the momentum score, corridor articles, and Upcoming Developments. The old database columns and tables stay. The first test (whole neighborhood only) found 6 of 15 known stories, so the section never claims to be complete.

## Summary inside the section (December 28, 2026)
- User: "The news section should have the one-line takeaway when it's collapsed. When we expand, we can probably have a little summary there. This is the one place where we should probably have a summary versus an insight report."
- `writeNewsSummary` in `server/nearbyNews.ts`: the code sorts stories by kind (Opened, Closed, Announced, Development & Streets), the AI writes a sentence or two for each, and each is checked against its own stories only. After two failures the stories' own headlines are shown. It uses the summaries already saved, so there is no new search.
- The search still starts only when the section is opened, to save money. The user agreed.
- Printing hid every section header because `index.css` hides anything with `role="button"`. Clickable headings that must print carry `data-print-keep`.
