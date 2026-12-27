---
name: Competitors section (was Project Use Analysis)
description: User-requested scope, classification, and ranking rules for Project Use Analysis
---

**Changed 2026-12-27.** The section is now called **Competitors** and shows similar businesses only: licensed competitors and Google Maps competitors, with the same two headings for every business use. The internal id is still `analysis`.

The demand and money panels were not deleted. They are the owner's own tools, shown only to accounts named in the private `OWNER_TOOLS_EMAILS` or `ADMIN_EMAILS` settings (`seesOwnerTools` in `server/auth.ts`, `ownerTools` on the page) and never on a shared report: slot gap estimator, site capacity & revenue, the calculator's daycare mode, CCAP, children's ages, working parents, EV registrations, chargers for a gas station, vehicle ownership, senior population, food access. `OWNER_TOOLS_EMAILS` gives no maintenance access. Never put an email address in the code.

Daycare supply and average prices are in Schools & Childcare, for everyone. The rules below still hold for the owner's panels.


Project Use Analysis uses one ZIP/community-area control for its area-scoped panels. Radius-only uses must not display that control. Its body presents numbers, source classifications, and evidence limitations rather than takeaway prose.

Competition belongs in Project Use Analysis, not Zoning & Allowed Uses.

**Why:** The user explicitly said competition should not be in Zoning & Allowed Uses because Project Use Analysis already covers it.

**How to apply:** Keep nearby-competitor displays in Project Use Analysis; do not add duplicate competitor counts or competition subsections to zoning. Preserve zoning permissions and the intended-use selection there.

**Why:** The user requested a common structure across project uses and explicitly removed duplicate controls and interpretive sentences.

**How to apply:** Preserve the shared geographic selection when adding panels, keep license and Google Maps competitors separate, and put each subsection's scope and source information once at its end.

Ranks are contextual, not verdicts. The ranked input must equal the displayed metric from the same source. Community-area childcare supply and enhanced demographics come from different extracts despite both citing ACS; do not substitute one count for the other.

**Why:** Ranking the enhanced demographic count beside the supply count would silently rank a different measurement. Joining existing supply values for the supply rank preserves the demographic record without pretending the extracts agree.

**How to apply:** Keep each extract's original record and denominator. Rank supply using supply inputs, demographic metrics using demographic inputs, and suppress an unverified rank rather than attach it to a different displayed value.

The labor-force delta bands at 5 and 12 percentage points are a deliberate user-approved exception to the outside-authority color rule. Their footer must identify them as the product's own planning convention, not a published standard.

**Why:** The user requested those existing cut points and the explicit disclaimer while retaining the published childcare-supply classification logic. They separately rejected Area Detail's red large-delta badge and demand interpretation because the threshold was a product invention.

**How to apply:** Do not present these bands as an official childcare-access or Census classification, and do not introduce additional local thresholds without clear attribution. Area Detail keeps a neutral numeric delta in percentage points, without inferring daycare demand or applying a red threshold verdict.

The supplied Project Use Analysis HTML examples are visual references, not replacements for audited source definitions when those disagree.

**Why:** The domain-panel audit found example ranks and cut points that described a different measurement from the live provider. Matching an illustrative screenshot's numbers would silently change the meaning of the report.

**How to apply:** Check the provider's actual ranked input, denominator and classification rules before implementing a mockup. Preserve those semantics and disclose planning estimates or partial inventory coverage rather than imply independently observed counts.

Do not substitute a sum of a partial ZIP inventory for the official Cook County EV series just to fill an unavailable chart.

**Why:** The legacy EV builder's ZIP-derived county aggregate and the official county observations are different coverage sets, even though both can be labeled Cook County.

**How to apply:** Keep the county series tied to official county observations. An unavailable series is preferable to a silently substituted narrower geography when changing EV ingest or refresh behavior.

Gas Station Project Use Analysis must include historical EV registration trends, not just nearby charging stations.

**Why:** The user confirmed that gas-station research should pair nearby charging infrastructure with EV adoption history, rather than show charging locations alone.

**How to apply:** Preserve that project-use scope when revising the panel layout. Registration counts describe vehicles, not the number of households that own EVs.

## Zoning decides before anything is looked up (built December 26, 2026)
**User:** "If the zoning use is not allowed, and there are levels to this, obviously, why are we pulling competitors right away". Example: Shelter (Animal) on an RS-3 lot.

- One rule, `useScanDecision` in `shared/projectUses.ts`, used by the page and the Insight Report evidence. Not allowed: no lookup. Home use: no lookup (it was searching Google for "Detached House"). By right, special use, or conditions: runs. Zoning unknown: runs, because unknown is not a no.
- "Run It Anyway" covers a business already operating there legally and a planned rezoning. It is not offered on shared reports, or when a special district bans the use.
- Never compare `selectedProjectType` to open a use panel; use `scanUse`.
