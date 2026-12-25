---
name: Permits and violations review findings
description: What the December 2026 review of Permits & Violations found, with City data checks. Recommended fixes await the user's go-ahead.
---

Checked live against the City datasets on December 25, 2026. Nothing built yet.

- **Permit status is guessed.** `dobDerived` in RunDetail marks any permit without
  "complete" as "Expired · not closed / no final inspection recorded" after 18
  months. The City publishes no status for 303,471 permits (easy permits, signs,
  elevators, scaffolding, porches). Its real statuses (Active, Expired, Suspended,
  Cancelled, Revoked, Phased permitting) are not shown.
- **User's rule (December 25, 2026):** a violation followed by a sale is read like a
  foreclosure or lis pendens filing followed by one, unless the sale was all cash.
  Use the sale and mortgage matching in `shared/recorderFilingDetails.ts`, not the
  five-year cutoff. Keep the City's own status visible beside it.
- **Example of the status guess:** permit 100691297 at 522 N Claremont (easy permit,
  2017) has no City status, yet the page labels it "Expired · not closed".
- **Old open violations are called "not a current problem"** and a record with only
  those reads "clean". The City defines Open as open; about 1.0 of 1.16 million open
  ones are over five years old. The City also warns the data is historical and may
  not reflect current condition, and points to the title commitment, Circuit Court
  and Administrative Hearings for outstanding actions.
- **Recent violations that are Complied or No Entry are never listed.**
- **Street type is dropped in the violation match**, so 18th St and 18th Pl mix: 47
  of 353 W 18th house numbers with violations exist on both.
- **Permits stop at 15 years**; the City's file starts in 2006.
- Unused and free: inspector comments (what is actually wrong), `pin_list` on
  permits, `property_group` on violations, Ordinance Violations (Buildings)
  `awqx-tuwv` (hearing outcomes), Building Code Scofflaw List `crg5-4zyp`.
- The permit, violation and hearing wording also reaches scanBuilder, Compare,
  reportPdf and the chat/insight text; change them together.
