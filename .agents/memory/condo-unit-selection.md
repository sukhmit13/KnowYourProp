---
name: Condo unit selection
description: Scope of unit autocomplete and parcel selection for condo searches.
---

Offer unit autocomplete only for condos with separately identified unit PINs, not ordinary multifamily buildings whose apartments share one property PIN.

**Why:** The user explicitly limited unit autocomplete to condos and explained that other multifamily properties have one PIN associated with the address.

**How to apply:** Require supported condo/unit-parcel evidence before presenting a unit-PIN selector. Do not turn apartment numbers in a single-PIN building into separate properties. Preserve an explicitly entered unit in the search identity without treating it as proof of a separate parcel.

Listing/marketing unit labels can differ from county property-unit labels. Do not equate them through partial string matches, nearest coordinates, or a tax mailing address.

**Why:** A listing explicitly identified a unit while the official parcel-address feed returned different unit labels. The user requires the report's records to belong to the requested unit, not another condo or the rest of the building.

**How to apply:** Require property-specific PIN evidence to establish an alias. Preserve listing units through geocoding and same-building autocomplete; when no exact or verified alias match exists, leave the parcel unresolved rather than substituting one.

Choosing a different county-listed unit is a change of search property, not verification of a marketing-unit alias. Do not carry the original listing's physical details or source association onto that different unit.

**Why:** User selection establishes which county parcel to search, but does not establish that another unit's listing data belongs to it.

**How to apply:** Keep listing-derived details only when the explicit listing unit matches the confirmed county unit, or independent property-specific evidence verifies the alias.

Upstream search addresses can omit the comma before Chicago and place the unit after the city. Such formatting is not evidence that the unit is absent.

**Why:** A real condo search returned an address in that shape despite the county publishing an exact unit and PIN. Equivalent address strings share cache identities, so an incorrectly formed query can also contaminate a correctly punctuated lookup.

**How to apply:** Normalize the street/locality boundary before both querying and caching. Preserve Chicago when it is the street name. An unavailable unit list must be described as unverified, not as proof of a missing unit or multiple condo records.

Unit identity is not restricted to numbers: preserve alphabetic labels, hyphens and leading zeros exactly. Unit choices must come from condo evidence, not broad address-autocomplete matches.

**Why:** The prior geocoder-artifact workaround assumed real units contain digits, which is not a valid domain constraint. Partial matching also risks substituting a different property.

**How to apply:** Keep geocoder cleanup separate from user/county unit identity. Require exact unique county matches; ambiguous labels stay unselectable rather than silently choosing a PIN.

Web searches should show verified condo units directly in address autocomplete, without a separate confirmation step for an exact unit.

**Why:** The user said, “We're trying to limit steps and make it easier for the user. That's always a guiding principle.”

**How to apply:** Minimize steps throughout this project. Let selecting a verified unit continue directly; request extra input only when needed to resolve missing, ambiguous, or unavailable property identity.
