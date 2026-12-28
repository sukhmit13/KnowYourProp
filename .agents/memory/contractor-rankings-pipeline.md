---
name: Contractor rankings pipeline
description: How Contractor Discovery data is built from permits, and the rules that keep its rankings/activity honest.
---

Contractor Discovery is derived **entirely from the Chicago Building Permits Socrata dataset (ydr8-5enu)** — there is no contractor API. Trade classification is keyword matching on work descriptions (one permit can count toward multiple trades; falls back to `general`), so specialty breakdowns are inflated by nature.

Rules established (July 2026):
- **Never rank a trade by global totals.** When a specialty is selected, sort by permits *in that trade* and require primary-specialty match or ≥3 trade permits. **Why:** mega-electricians topped every trade (even "Bathroom") because filtering only needed one matching permit.
- **Compute active/inactive live from lastPermitDate** (≤30d Active, ≤90d Recent, else Inactive) — never trust the build-time `isActive` flag, which freezes at index-build time and disagrees with badges once data ages.
- **Rebuilds must fail hard, never publish partial data:** the build script throws on any fetch failure, sanity-checks size (≥100k permits, ≥1k contractors), and writes atomically (tmp + rename). **Why:** it previously `break`-ed on errors and wrote whatever it had.
- rankings.json refreshes monthly via the unified dataRefresh scheduler (30-day mtime check, async exec of the build script; included in startup/hot-reload stale checks).
- **Project-work searches rank by matching permit descriptions, not global totals.** Bathroom and tile are explicit work-type evidence, with tile separate from general flooring. **Why:** broad permit totals cannot answer who has performed a requested kind of work. **How to apply:** rebuild the permit index whenever work-type logic changes and use its local search data if a live ranking feed times out.
- **Subcontractor evidence is permit-level and intersectional.** Scan every City contact slot, exclude owner-as-contractor entries, retain raw City types plus normalized roles, and require role + scope + property context to occur on the same permit. **Why:** aggregate filters can falsely join unrelated permits and imply experience the record does not support. **How to apply:** keep work scope separate from property context, use strict kitchen/bath buckets only for narrow descriptions, and label cost as the whole-permit value—not contractor compensation.

**How to apply:** any new permit-derived ranking (architects, expeditors, etc.) should follow the same pattern — trade-specific sorting, live activity, fail-hard atomic rebuilds.

## Architects, general contractors and expediters (December 28, 2026)
- `server/architectRankings.ts` used to read only the first name on each permit. It saw 44% of architects' permits, 23% of general contractors' and 3% of expediters'. It also missed the labels and the name order of the City's newer permit system, and an OR without brackets gave expediters 7,069 single-family jobs where 23 was right.
- Now all 15 places are read, from the same download as the contractor index, kept 14 days. No live calls when a page opens.
- "REGISTERED DESIGN PROFESSIONAL" covers architects and engineers. Such a permit counts for an architect only when the City elsewhere calls that person an architect and never an engineer, so a few architects can still be undercounted.
- Owners acting as their own general contractor are not ranked: they are not for hire.
- `newHouseCount` is new-construction permits whose own words describe one home.
- **User (December 28, 2026):** the Insight Report names who worked on the property, for every residential report, with volume or similar for context. Counts are permits a name appears on, never quality, never a success rate.
