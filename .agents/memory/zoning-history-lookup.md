---
name: Zoning history lookup (Legistar + ZBA)
description: Range-address matching rules and Legistar API quirks for the zoning-history feature
---

# Zoning history lookup

- **Ordinance titles use hyphenated range addresses.** City Council matter titles often write "520-22 N Claremont Ave" (abbreviated upper bound = 522) instead of a single house number. Never search Legistar by exact `"<num> <dir> <street>"` substring — search street-only and verify the house number locally with range-aware matching (parity-aware; abbreviated bounds borrow leading digits; reject cross-parity or >200-span ranges; `(?<![\d-])` guard so 1522 doesn't match 522).
- **Why:** exact-number substring silently returned zero results for properties rezoned under a range address.
- **How to apply:** helpers `houseNumberMatches`/`houseTokensMatch`/`addressesMatch` in the zoning-history module are exported for tests; reuse them for any address-vs-record matching (ZBA records share the same trap).
- **Verified co-parcels are searched too.** When assemblage detection passes (shared deed + adjacency — never owner-name match), companion addresses go along as `?alt=` params; the server groups targets by street and accepts any target's number or covering range. Dedupe merged Legistar rows by MatterId → GUID → file → title+date.
- **Councilmatic is the primary source.** Its City Council record pages preserve application text that gives richer zoning context than the Legistar matter API. Search Councilmatic first; use the official Legistar API only when Councilmatic returns no usable rows. Its search scraper splits on `<p class="h4">`, detects next-page links, and logs loudly if a results page parses to zero blocks. A 45s end-to-end deadline spans both sources so outages cannot stack timeouts.
- **Councilmatic’s page text can outlive its PDF links.** The embedded ordinance/application text may still include applicant contacts, attorney/law-office fields, and zoning districts even when the Councilmatic proxy PDF or old Legistar attachment is missing or expired. **Why:** older ordinance PDFs can return 404 while the page remains available. **How to apply:** enrich from the page text first, then merge any PDF-derived fields; only display contacts explicitly labeled as the applicant’s zoning attorney.
- **Application forms can name multiple current districts without hyphens.** Treat values such as `RS3 ... and RT4` as a multi-district map amendment (`RS-3 + RT-4 → RT-4`), not a single-zone change. **Why:** the form can describe one zoning lot spanning two districts. **How to apply:** preserve the listed districts and label the development/coach-house narrative as application context, never as proof of a separate variance or entitlement.
- **Legistar web API can go down platform-side.** `webapi.legistar.com/v1/chicago` has returned `"LegistarConnectionString setting is not set up in InSite for client: chicago"` for every query (seen Aug 2026). When zoning history is empty, check the raw API before blaming matching logic.
- Street suffixes are stripped during matching, so "N Claremont Ave" vs "N Claremont Pl" are indistinguishable — known accepted exposure.

## Empty-result interpretation

Distinguish “didn't find anything” from “unable to find anything because the search didn't work.” A publisher's incomplete historical archive is a separate limitation, not proof that an address search failed.

**Why:** The user requested that the zoning-history summary badge reflect the actual search outcome rather than labeling a successful empty search as incomplete.

**How to apply:** Verify source completion before making a no-match claim. Retain archive-date limitations in the detail text without implying that no historical application ever existed.

## Busy-street search performance

Do not rely on pagination concurrency alone to finish Councilmatic searches for busy streets. Its observed response throughput remained effectively serial even with concurrent requests. Full-document street searches also include many body-only references that the property's title-address matcher would never accept.

**Why:** Milwaukee Avenue searches repeatedly exhausted the deadline despite parallel fetching. Councilmatic's verified `title:` search removed the irrelevant body-only matches without dropping the supported title-address/range evidence.

**How to apply:** Keep retrieval scope aligned with the evidence the matcher actually accepts. If future work adds body-text address matching, revisit title-only retrieval explicitly rather than assuming its coverage is sufficient. Preserve incomplete status on actual source failures.

## What expires and what does not (checked December 26, 2026)

- An ordinary rezoning has no end date found in the code. Say nothing about lapse for it.
- A **Type 1** rezoning outside a downtown (D) district needs a building permit within 2 years of the ordinance's effective date (17-13-0311). Without one the Zoning Administrator must start a rezoning back. The district stays until the Council votes. No extension was found, so do not mention one.
- A Zoning Board **variation** (17-13-1106) or **special use** (17-13-0909) is void after 12 months unless a permit is applied for or the use starts.
- Code text was read through search results; the code site refuses this machine.
