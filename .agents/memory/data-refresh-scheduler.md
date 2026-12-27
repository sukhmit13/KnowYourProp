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
| James Beard winners | Wikipedia's award pages by decade plus its America's Classics list, matched to current City licenses (`server/jamesBeard.ts`). A place shows only if the City licensed that name there by the award year, so closed restaurants and later branches drop out. Chef awards name the chef, who may have moved on. The foundation offers only a search page | 14 days |
| Michelin Guide | Open copy of the guide on GitHub (`ngshiheng/michelin-my-maps`), rebuilt about monthly; Michelin itself offers no download. Its author publishes it for research use, so permission is the owner's call | 14 days |
| Zoning, when the City's zoning map does not answer | City data portal copy of the same map, `dj47-wfun`, asked for the one point. No file is kept | live |
| ZIP, ward, community area, neighborhood and TIF outlines | City maps `unjd-c2ca`, `p293-wvbd`, `igwz-8jzy`, `y6yq-dbs2`, `eejr-xtfb` | 30 days, TIF 7 |
| R3 areas | The State R3 office's own tract map on ArcGIS (`server/r3Areas.ts`). All of Cook County, so it includes suburbs | 14 days |
| Contractor rankings | City building permits `ydr8-5enu`, last five years | 30 days |
| Crime by community area | City crimes `ijzp-q8t2`, latest 12 finished months and the same months back to 2019 | 14 days |
| SBA file links | SBA page | 7 days |

Never count licenses from the full license history (`r5kz-chrr`) by status "issued". It has a row for every license and renewal ever issued, closed businesses included.

Also refreshing themselves: CTA ridership, zoning cases, demographics, EV registrations, fair market rents, Inside Airbnb.

## Still without a safe automatic refresh
Fix each in its section's review.

| Section | File | State |
|---|---|---|
| Transit | `metra_line_ridership.json` | May 2026. No automatic line-by-line source: metra.com and the regional hub refuse automated visits. Always show its month. The owner wants rides by line first; the all-lines total only sits under them, never alone. Next step is asking the hub for permission or a feed. |
| Transit | `metra_ridership.json` | 2018 station survey, the last one found |
| Property Taxes | `tax_bills/` | The Assessor publishes one tax database a year, about 1 GB packed and 10 GB open, too large for the site to open itself. The 2025 edition came out November 10, 2026. Nothing goes wrong when it ages: the Treasurer's page gives current bills, and this file only fills older years. Run `scripts/build_tax_bill_history.py` when the next edition is out. |
| Zoning & Zoning History | `zba_snapshot.json` | Signed Zoning Board decisions, read again monthly by the development copy and carried over at the next publish. The live site reads the City's newest decisions itself, so this only supplies names on older ones. |
| Neighborhood & People | Mayoral results and City referendums | No automatic source: the State holds only its own elections and the City board's site refuses automated visits. The panel links to the board. |

## Yearly and monthly rebuilds
Mortgage records are `hmdaLists()` in `server/hmda.ts`: the newest three years, one file each, run beside `CITY_LISTS`. The zoning attorney index still runs from `runAllRefreshes` behind the `g.__dataRefreshing` guard.

Certified (MBE/WBE/VBE/BEPD) contractors: the City's directory needs a person to type a code, so the site links to it and keeps no copy. The certification labels on report professionals came from that copy and are gone too. Older commits still hold the copy, with phone numbers and emails.
