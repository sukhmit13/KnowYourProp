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

**Pull only after payment, hidden from the report. Dataset connected, but these lookups are not in the site yet:**
- Each comp's condition and amenities from the home card (`char_repair_cnd`, `char_air`, garage, basement). The report's comps use size and class only.
- The strongest reduced home near this one, across every open year, and which office lowered it.
- Township homes lowered to what the owner paid (only when the request rests on a purchase price).
- How the County treated each sale the appeal uses.
- Vacant-lot comps by zoning, size and land value; lots charged for a building that is gone.
- Aerial photos for past years with that year's parcel lines (`CookOrtho<year>`, `parcelHistorical`).
- The value the County puts on a second building.
- Our estimate from the County's 2024 method. Private to the owner, never in a packet.
- The name and address the County mails the assessment to (`3723-97qp`), for the owner only. The report already shows the Treasurer's tax bill mailing.
- The County's list of open exemption filings (the report links to it; it does not read it).

**From the owner, never from a dataset:** purchase papers, photos, inspection, survey, the Assessor's Home Value Report, signatures.

**Logic, not data, still only in the appeal tool:** choosing years and comps, the target value, savings, forms, packet, its checks, and filing steps.
