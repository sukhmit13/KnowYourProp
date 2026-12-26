---
name: Data refresh scheduler
description: Which data lists refresh themselves, how, and which files still have no automatic source.
---

**Owner's rule:** no section may depend on a file somebody uploads. Every list refreshes itself from its public source.

## Kept lists
`server/cityLists.ts` says where each list comes from. `server/keptLists.ts` keeps it current. `refreshLists()` in `dataRefresh.ts` runs at start and every 6 hours.

- A list's age is the date written **inside** it. File dates reset with every publish, so they made old lists look new.
- A new copy goes to the shared database as well as disk. Published servers lose their disk; a restarted one restores the saved copy.
- Read lists through `DATA_DIR`, never `process.cwd()/server/data`. The published app runs from `dist`, so the two are different folders and refreshed copies never reached the readers.
- A failed or implausibly short download never replaces a good list.
- Readers clear their memory with `onListChange(file, clear)`.

| List | Source | Checked |
|---|---|---|
| Restaurants, coffee, bars, liquor, nightclubs, venues, breweries, hotels, vets, pet stores, massage, auto repair, gas, day care | City "Business Licenses - Current Active" `uupf-x98q` | 14 days |
| Groceries | USDA SNAP Retailer Locator: supermarkets, super stores, grocery stores | 14 days |
| Dispensaries | IDFPR license PDF | 14 days |
| EV chargers | City `fi3z-jc3f` | 14 days |
| Alderpeople | City `htai-wnw4` | 14 days |
| Metra, all lines together | FTA `8bui-9xvu`, agency 50118, mode CR | 14 days |
| Tax appeal attorneys | Cook County Board of Review Appeal Decision History, last six tax years | 14 days |
| Alderperson time in office and attendance | City Clerk roll calls (`api.chicityclerkelms.chicago.gov`), current Council term; cancelled meetings and sittings without a quorum left out | 14 days |
| Michelin Guide | Open copy of the guide on GitHub (`ngshiheng/michelin-my-maps`), rebuilt about monthly; Michelin itself offers no download. Its author publishes it for research use, so permission is the owner's call | 14 days |
| Contractor rankings | City building permits `ydr8-5enu`, last five years | 30 days |
| SBA file links | SBA page | 7 days |

Never count licenses from the full license history (`r5kz-chrr`) by status "issued". It has a row for every license and renewal ever issued, closed businesses included.

Also refreshing themselves: CTA ridership, zoning cases, demographics, EV registrations, fair market rents, Inside Airbnb.

## Still without a safe automatic refresh
Fix each in its section's review.

| Section | File | State |
|---|---|---|
| Transit | `metra_line_ridership.json` | May 2026. No automatic line-by-line source: metra.com and the regional hub refuse automated visits. Always show its month. The owner wants rides by line first; the all-lines total only sits under them, never alone. Next step is asking the hub for permission or a feed. |
| Transit | `metra_ridership.json` | 2018 station survey, the last one found |
| Schools & Childcare | `community_area_childcare.json`, `childcare_enhanced_zip.json`, `cook_zip_*.xlsx`, `chicago_capacity_by_*` | Uploaded |
| Neighborhood & People | Mayoral results and City referendums | No automatic source: the State holds only its own elections and the City board's site refuses automated visits. The panel links to the board. |
| Entertainment & Culture | `chicago_jba_restaurants.json` | Uploaded |
| Discovery page | `minority_contractors.json` (City dataset gone) | Uploaded |

## Yearly and monthly rebuilds
Mortgage records are `hmdaLists()` in `server/hmda.ts`: the newest three years, one file each, run beside `CITY_LISTS`. The zoning attorney index still runs from `runAllRefreshes` behind the `g.__dataRefreshing` guard. `onRefresh` keys left: `capacity`, `zba`.
