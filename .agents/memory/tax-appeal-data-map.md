---
name: Tax appeal data map
description: Which records a full tax appeal needs, which the report already has, and when each is pulled.
---

Rule from the product owner (Jan 2, 2027): appeal-only data is not pulled until someone decides to appeal and pays. The light check
in the report (similar homes' assessed values and past appeal results) stays, because it tells them whether there is a case first.

**Already in the report, and reused by an appeal (never pulled twice):** County parcel and home card (`pabr-t5kh`, `x54s-btds`),
assessed values (`uzyt-m557`), Board and Assessor appeals (`7pny-nedm`, `y282-6ig3`), State appeal board cases, County sales and State
sale filings (`wvhk-k5uv`, `it54-y4c6`), exemptions by year, tax bills, City permits (`ydr8-5enu`), zoning (`dj47-wfun`), street
direction (`pr57-gg9e`), building outlines and heights, newest aerial photo, the active or last listing, filed surveys.

**Built January 2, 2027, hidden (`server/appealRecords.ts`, `shared/appealFiling.ts`, `server/appealFiling.ts`).** No page or web address
reaches it, and nothing calls it but `scripts/appeal_records.ts`. When the appeal becomes a product, call `getAppealRecords` only after payment.
- With a report it reuses the saved sections. Without one it looks up only the sections an appeal uses. Appeal-only records never go into the
  report's record, because the Insight Report and the chat read everything in there.
- This property: every building card, each office's value, reductions and sales by year, and the name and mailing address the County has (never cached),
  compared with the mailing address on the tax bill. Title is read for the property only, with no search under the owner's name.
- Every home within half a mile in the township: the same facts, with condition, garage, basement and air, which office lowered it, how the County marked each sale, zoning and kind of street.
- Township homes that sold for a similar price and were then lowered, with what the State filing says. Only with a purchase price.
- Vacant lots within half a mile with City map size, zoning, kind of street and land value. Only for a vacant or garage-only lot.
- Past aerial photos with that year's lot lines; wrecking permits nearby; the filed survey only when sizes are in doubt, because reading one costs money.
- A source that doesn't answer is "not checked", never "none".
- Matched 126 of 126 figures in three packets and 30 of 30 vacant lots worked out by the appeal tool.

**Refreshed by the site every week:** Board of Review filing and evidence dates by township, the links on the Board's forms page, the date on the
Board's rules, and the Assessor's list of open online filings. Dates older than three weeks say "check needed", never open or closed.

**Checked by a person on the date in the rule watch:** the Assessor's two blank forms, its rules and its township calendar. Its site refuses automated reads.
Do not work around that. Blank forms are in `server/data/appeal_forms/`; `blankForm` says when to look for a newer one.

**Not in the site, on purpose or not yet:**
- The Assessor's own sales file (how its model treated a sale). About 200 MB in a format the server can't read today. Useful, not required. Never read seller, buyer or reviewer fields.
- Our 2024 estimates. Private, and this code is public. The same goes for how comps, years and the target value are chosen.
- State appeal board decisions used as examples: short facts with a link, no names.
- Online notary service. Optional, and only with the product owner's account key.

**After filing (not built):** check the Assessor and Board results each month by PIN, in the datasets already connected, then the Treasurer's refund application. The public data has no decision dates.

**Build order when the appeal moves to the site:** reuse the saved report first, pull only what is missing after payment (built), store it with the appeal and not in the report page, then run the packet checks.

**From the owner, never from a dataset:** purchase papers, photos, inspection, survey, the Assessor's Home Value Report, signatures.

**Logic, not data, still only in the appeal tool:** choosing years and comps, the target value, savings, forms, packet, its checks, and filing steps.

**Running list:** when the appeal tool or the Insight Report starts using a new source, add it here or to the section's own note the same day, with whether the site reads it yet.
