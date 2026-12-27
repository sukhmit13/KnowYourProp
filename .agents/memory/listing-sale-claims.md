---
name: Listing sale claims
description: A sale read from a listing site is shown only when the county has a deed near that date, or when an earlier check saw the property for sale.
---

Listing pages carry cards for nearby homes with their own "SOLD" labels. A web search read a
neighbor's card on Redfin as the subject's sale, and the report header showed a 2026 sale that
never happened. The first lookup had no check behind it.

`listingAsShown(snapshot, countySales)` in `shared/marketStatus.ts` is the one gate. Every place
that shows a listing or hands it to an AI must use it: header, Active Listing, PDF, Insight
Report, assistant. Without county support:
- never seen for sale by an earlier check: the sale, its price and its sentences are left out;
- seen for sale first (`wasOnMarket`): "Reported sold", with "not in county sale records yet".

Cost of the rule: a real sale not yet in county records, on a property never looked up while it
was for sale, is not mentioned until the county publishes the deed. The user puts accuracy first.

**Automatic "Sold":** the same gate turns a tracked listing to Sold when a deed on the same parcel is dated on or after the
listing date (state filings bring this weeks sooner than the county). Not for leases, gifts, relatives, quit claims,
foreclosures, month-only dates, or a listing still seen for sale more than 60 days after the deed (listed again).

**"Likely cash"** (`likelyCashSale`) needs a finished Recorder search, 90 days since the sale, and no mortgage under any name from
30 days before to 90 days after.
