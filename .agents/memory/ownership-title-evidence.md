---
name: Ownership & Title evidence
description: Evidence and wording rules for the unified ownership, sale, debt, and title-status report section.
---

Other-parcel display should be tied to the specific mortgage that includes those parcels. Sale coverage must be evaluated separately for each transaction, never carried backward or forward from another sale or mortgage.

**Why:** The user wants other parcels shown when they are part of the mortgage and emphasized that parcels may join a later sale without participating in earlier sales. A combined transaction price cannot be attributed to the searched PIN/address without a documented allocation.

**How to apply:** Preserve the existing companion-address identification approach while separating it from instrument coverage. For each sale, establish its own supported parcel scope; when a multi-parcel transaction has no stated allocation, label the price as combined consideration with the subject-PIN allocation unknown. Never assume equal allocation or comparable scope across sales.

The financial timeline should distinguish individual-parcel mortgages from multi-parcel/portfolio financing and prominently flag portfolio events with an asterisk and an explanation.

**Why:** The user emphasized that entry into portfolio financing changes how the property's debt and value history can be interpreted; the total loan ordinarily has no known allocation to the searched address.

**How to apply:** Attach the scope warning to each supported portfolio event, not just a general footnote. Do not call unknown scope single-parcel, infer property appreciation from portfolio totals, or claim a transition/refinance relationship without supporting evidence.

Debt facts in Ownership & Title must come from the reconciled debt snapshot, never directly from raw recorder mortgage rows. A missing snapshot is an explicit unresolved state, not permission to infer active debt. Failed title searches also remain unknown rather than becoming clear title.

**Why:** Raw mortgage rows do not apply releases, sale-based clearing, lien position, or extraction confidence. Presenting them as active debt can turn historical instruments into apparent current obligations.

**How to apply:** Preserve original-recorded-principal wording (never balance), maximum-indebtedness wording for revolving lines, confidence gates for rate/maturity, and explicit verification caveats for inferred refinance or probable-clearance states. Keep released/probably-cleared filings visible as muted history with the best available release evidence.

The ownership and debt timeline primarily shows amounts and timing across sales and financing changes, including refinances without a sale.

**Why:** The user explained that this financial history helps understand value between sales; the timeline is not primarily a list of legal filings.

**How to apply:** Prioritize sale prices, recorded borrowing amounts, financing dates and supported refinancing relationships. The user approved keeping foreclosure-related filings as secondary date-specific context, especially around a substantially lower sale. Ordinary contractor/tax liens and generic judgments remain in detailed filing records rather than crowding the financial timeline. Do not infer that foreclosure caused a lower sale price from chronology alone. A larger loan is a financing observation, not proof of appreciation or an appraisal; any inferred property value needs a separate, explicit basis.

Liens and judgments in both the debt timeline and historical filings must identify the type and underlying claim when supported, not merely repeat “Lien” or “Judgment.”

**Why:** The user explicitly requested distinguishing foreclosure, contractor liens and other judgments/claims, including historical generic filings.

**How to apply:** Use document-supported type/cause, creditor/debtor, court/case and recorded amount; never assume grantor/grantee roles or infer the cause from names. Unidentified types and unstated causes stay explicitly unspecified. Only foreclosure-related proceedings accompany the main financial timeline; other claims remain fully described in the detailed filing records. Keep release evidence and historical qualifications visible, and owner-name results separate.

Verified Recorder “Prior Documents” links must supplement PDF-extracted release references during reconciliation.

**Why:** OCR compressed a release’s references into shorthand and left an already-released historical mortgage in the unreleased stack, even though the county detail page listed exact instrument numbers.

**How to apply:** Merge explicit same-instrument county references at analysis time without rewriting immutable PDF extractions. Never guess how to expand OCR shorthand. Version the derived reconciliation so older classifications and takeaways are rebuilt.

Recorder retrieval and debt reconciliation must complete as one connected report flow; an initial missing snapshot is not evidence that an ongoing build failed.

**Why:** A production report displayed “unavailable” while its analysis was still running and saved successfully shortly afterward. A once-per-PIN browser guard also prevented rebuilding after a fresh Recorder lookup.

**How to apply:** Distinguish pending/error/ready states, check saved results after long requests, offer explicit recovery using cached work, and bound automatic attempts by the index generation rather than the PIN alone. Polling saved results must not repeatedly trigger paid builds.

Recorder searches can return a Cloudflare 403 block page even in an ordinary Playwright browser. Zero parsed document rows alone is not evidence of a successful empty search.

**Why:** A live browser probe encountered this response while an affected production cache contained zero documents and no owner. A blocked HTML page can otherwise look like a property with no recorded instruments.

**How to apply:** Require a successful response and positive identification of the Recorder results page or its explicit no-records state before accepting emptiness. Failed access must remain unknown and must not erase verified cached history or support a clear-title claim.

On 2026-11-05 Chicago local time, a fresh browser session from the workspace received Cloudflare HTTP 403 on the Recorder homepage, search page, and direct parcel-results page. Visiting the homepage first did not establish a usable session. The agent's separate web-fetch reader could retrieve the parcel's real indexed documents through the same official URL.

**Why:** This distinguishes environment-specific access refusal from a dead source, wrong parcel URL, absent instruments, or a proven missing-cookie requirement. Agent-side retrieval is not an application-runtime fallback.

**How to apply:** Verify any replacement from the running application's environment before declaring access restored. Owner-name search completion and parcel search completion need independent positive page verification; a stored timestamp alone is insufficient evidence that a name search succeeded.

When diagnosing Recorder access, test a configured proxy against a neutral control URL as well as the Recorder URL. A Recorder navigation timeout alone cannot distinguish a county refusal from an unusable proxy. Validate the returned page even when an intermediary reports HTTP 200.

**Why:** A Recorder proxy request timed out while the same proxy's control request returned HTTP 407; a separate reader endpoint returned HTTP 200 containing the county's Cloudflare block page. Neither route had restored record access.

**How to apply:** Establish proxy health before changing Recorder parsing or navigation. Require actual county result-page evidence, not the intermediary's success status, and do not attribute a proxy authentication failure to Cook County.

Recorder retrieval and document analysis are a launch requirement, not optional report enhancements.

**Why:** The user said, “I can't put a site out there where it's not pulling the recorder records of deeds and us being able to analyze it.” Do not substitute subscription-growth or agentic-feature work for making this core workflow reliable.

**How to apply:** Verify the list, actual instrument PDFs, and downstream analysis before describing Recorder access as restored. Distinguish development verification from the published site's behavior.

The hosted-browser fallback is deliberately secondary to direct access and cached evidence. Its minimum charge applies per session, not per report.

**Why:** The user approved testing Firecrawl after discussing additional operating costs. Separate parcel, owner-name, and PDF-download sessions can each incur the one-minute minimum even when their combined work is short.

**How to apply:** Measure complete cold-report session counts before quoting per-report cost; do not extrapolate the single-session document-download test to the whole pipeline. Close provider sessions explicitly and keep public cached-report views from initiating paid retrievals.

Empty Recorder searches are deliberately verified live rather than persisted as reusable evidence. Legacy empty caches have no trustworthy page-validation provenance.

**Why:** Historical empty rows can represent blocked searches. Rechecking a genuine empty property costs another lookup, but accepting an unproven empty cache can falsely imply clear title. A new empty response must also never erase previously retrieved instruments.

**How to apply:** Keep this conservative distinction unless durable, versioned verification provenance is introduced for empty searches. Freshness alone does not make an empty cache trustworthy.

Cross-collateralization must be a **loan-specific, valid-PIN evidence claim**, never inferred from raw OCR PIN count, an extraction boolean, loan amount, or the owner's companion parcels. A malformed OCR PIN can count as a second raw string while the Recorder index only assigns the loan to the subject parcel. Distinguish "only one PIN identified in available records" from proof that a loan could not cover any other property.

**Why:** A single-parcel bank mortgage was depicted as blanket debt because the OCR extraction held a malformed second PIN; its companion parcel's Recorder index did not list that mortgage. Optional AI takeaways and old cached snapshots can repeat the error after the deterministic calculation is fixed.

**How to apply:** Normalize and validate 10-/14-digit Cook County PINs before counting distinct collateral. Bind each loan's displayed PINs to its own instrument/index evidence; fail closed if a resolved blanket flag disagrees with the supported PIN set. Bump the snapshot schema when collateral rules change, and never reuse a takeaway against a changed or empty snapshot. If current loans have mixed scopes, suppress ambiguous cross-collateral language in the optional takeaway while per-loan records remain explicit.

Owner-name lien searches belong with Ownership & Title, but they are separate from parcel-specific property claims and must not be counted as liens against the subject property.

**Why:** The user wants owner liens in the ownership section; matching a recorded owner's name does not prove the lien attaches to this parcel or even that the person/entity is the same.

**How to apply:** Keep the owner-name search and its identity/release caveats as a separate subsection; never roll its results into the property's active-lien count, title-clear badge, or payoff assertion.

Report status badges must distinguish an in-progress check from a completed inconclusive check: use “Checking” during an initial lookup or retry without verified data. Retain a verified cached finding during refresh.

**Why:** A normal first report load showed “Status unknown” while Recorder records were still being fetched, which suggested the lookup had failed.

**How to apply:** Use the same pending-vs-settled distinction for future section headers and nested status badges. Do not let a missing response masquerade as a clean result or let a pending request mask an already supported adverse finding.

For Ownership & Title specifically, never display a “Status unknown” badge. Use “Potential liens” for any active foreclosure, lis pendens/litigation, or active lien; use “Title clear” when no active adverse filings exist (mortgages alone are fine, and liens/litigation/foreclosures that precede a recent genuine sale are resolved); and show no status badge at all when Recorder results are unavailable.

**Why:** The user explicitly stated: “the title status should not be unknown. If there's a foreclosure, litigation, or lien, it should say 'potential liens.' Obviously, mortgages are fine, but lis pendens are not, and it should not show any status. Title status should be clear if these liens precede any recent sales.”

**How to apply:** Resolve liens as well as foreclosures and lis pendens against the most recent genuine sale. Do not downgrade a verified Recorder index to unknown merely because a document detail page is pending or unavailable.

Unsupported water/utility balance checks are excluded from the report entirely for now, not relocated into Ownership & Title. A current utility-account balance and a Chicago Full Payment Certificate are different evidence types, not interchangeable clearance claims.

**Why:** The user superseded the earlier placement agreement and requested removing Pre-Title Check and its utility items because no reliable retrieval mechanism exists. The City's certificate is official clearance for a particular transfer, not merely a current account balance.

**How to apply:** Do not restore a utility placeholder or Pre-Title Check without a new request and a verified retrieval method. Preserve genuine recorded lien evidence in Ownership & Title. If utility access is implemented later, keep balances, recorded water liens, and issued certificates separate; missing access never means zero or paid in full.

Official reference: https://www.chicago.gov/city/en/depts/fin/supp_info/utility-billing/full-payment-certificates.html (checked 2026-09-30).

Ownership transfers and financing events belong in one newest-first history, with deed details included in each transfer rather than a second Chain of Title section. Keep Debt on Title as a separate status summary.

**Why:** The user approved combining the overlapping histories so a sale appears once with its supporting deed details.

**How to apply:** Preserve transfer parties, instrument links, qualifications, and expandable deed history when changing the combined presentation. Do not describe available transfers as a complete legal chain of title.

**Recorded easements and deed copies (added January 2027).** Both come from the same County Clerk recordings lookup the title section already uses, by the property's own PIN. `shared/recordedEasements.ts` lists documents the Clerk names as an easement, covenant, restriction, party wall or encroachment; people's names on them are left out. It cannot see an easement that is only drawn on a survey, written inside a deed, or recorded under the neighbor's PIN, and the page says so. `server/deedCopies.ts` keeps the deed PDF when the report reads it anyway and serves only deeds indexed on that PIN, to someone who has the report. No new source, nothing uploaded.

