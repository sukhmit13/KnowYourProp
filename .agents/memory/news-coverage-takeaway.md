---
name: News coverage takeaway
description: Site-specific news section — AI takeaway with report-data-first verification; XSS + validator rules.
---
The News & Media Coverage section (formerly Site-Specific Coverage) has a cached AI takeaway with a different shape than crime/hmda: `{section:{title,rows},articles[],meta[]}` stored in `runs.news_takeaway`.

**Rules that must hold:**
- `section.rows` is exactly `[insight verdict, caution caveat]`; rows.html is the ONLY model field rendered as HTML — it is server-sanitized (escape everything, restore bare `<b>` only) before persistence. Never widen the allowlist or render other model fields raw.
- Verification is parcel-tier only, three-state with `no_update` default, text must start "As of", "appears" never "did", and `source_anchor` must be one of the report's own section anchors. Report facts (licenses, listing status) are bound in code — the model never fetches.
- coParcelAddress from the POST body is ONLY an extra article-search term (sanitized), never a data source.
- Fail-closed: zero articles → no model call, section renders nothing; generation failure → client falls back to the plain article list (real data, no AI).

## Address identity before property attribution

Every publisher's property-news result must contain the subject's normalized street number, direction, and street in article-owned title or snippet text. A quoted, site-limited Google News search is not evidence that the returned article concerns the searched parcel.

**Why:** Google returned a redevelopment story about a different street, which was labeled “This parcel” and then compared with the subject property's licenses and permits.

**How to apply:** filter all property-news source hits before assigning parcel tiers or generating takeaways. Reject old cached takeaways lacking article-owned address evidence, including their derived section claims; do not merely hide a bad article while keeping its aggregate verdict.

**Why:** article titles are untrusted external RSS text inside the model context — prompt injection into persisted HTML is the attack path the sanitizer closes.

**Prod republish:** `ALTER TABLE runs ADD COLUMN IF NOT EXISTS news_takeaway jsonb, ADD COLUMN IF NOT EXISTS news_takeaway_generated_at timestamp;`

## Neighborhood News pipeline (same section family)
- Two-stage: batched LLM extraction per article (title+summary only — no body fetch) → code-side address-normalized dedup vs nearby-construction permits → validated takeaway.
- Anti-fabrication rule: extracted addresses/unit counts must literally occur in the article text or get dropped in code (never trust extraction output alone); one output per input id.
- Cached in runs.neighborhood_news_takeaway (+_generated_at). **Prod needs the same psql ALTER at republish** alongside hmda/news columns.
- Takeaway null = fail closed; client falls back to the old plain layout.

## News test result (2026-12-26, 3 runs, 4 addresses)
- $3.30, 85 s, 0 of 30 searches failed. One neighborhood about $0.15 and 7-28 s; one address $0.04-$0.07 and 2-5 s.
- Asking by neighborhood found 6 of 15 known stories within 0.6 mile in the last year; only 9 of 31 nearby stories came back in all three runs.
- Seven of the nine misses were already in Nearby Construction and New Businesses Nearby. One other (433 E 79th) was licensed over 12 months ago, and one was a closing.
- Asking by name works: the Flo closing at 1434 W Chicago came back 3 of 3 because its licensed business name was in the question.
- Wrong facts to guard against: 903 N Winchester dated a year late (permit is 2025-09-16); 2652 W Chicago reported as 46 and as 40 homes; passed closing dates still called planned.
- City address lookups must handle ranges: 2109 W Chicago is licensed as 2109-2111.
- Proposed, not yet approved: City records give the nearby list, news is searched by those addresses and names, neighborhood search only fills in closings and street work.

## Reversed order (user approved December 26, 2026; second test built, nothing on the site yet)
- **User:** "Reverse order, that makes sense"; use the established radius, and "we're going by the major corridors nearby as well."
- Radius: 1 mile, the same as Nearby Construction and New Businesses Nearby. A main street (City street classes 2 and 3 plus named corridors, `server/mainStreets.ts`) or a building of 5 or more homes counts for the whole mile; anything else only for the closest half mile.
- `server/nearbyNews.ts`: `pickLeads` takes at most 6 projects and 6 public-facing businesses from City records, `searchLead` searches each by address or name and keeps only stories about that address, `againstRecord` lets the City's home count and permit year win, `arrange` measures distance, `writeNearbyTakeaway` refuses filler, unknown numbers and "nearby" past half a mile.
- A search is shared between properties, so its distance must be set again for each one.
- `scripts/news_search_test.ts` runs the same four addresses and scores against the same 15 known stories (first test: 6). Only after it holds up: shared cache, the section itself, then retire the Google News feed, momentum score and corridor articles.
