---
name: Rides, Divvy, street direction and permit parking
description: Where the Transit section's street, parking, ride time and Divvy facts come from, and what they must not claim.
---
- `server/transitRides.ts` reads every trip on one ordinary weekday from the CTA and Metra schedules once a month (13 s, about 285 MB) and keeps `transit_rides.json` (1 MB). Read `stop_times.txt` as a stream: it is 370 MB unpacked.
- The weekday is the Tuesday to Thursday in the next three weeks with the most trips, so a holiday is never used.
- A destination needs 40% of the route's trips from that stop. Times are medians on board; the walk and wait are extra.
- `server/gettingAround.ts` asks the City live: Divvy `bbyy-e7gq` (only "In Service"), street map `pr57-gg9e`, permit zones `u9xt-hiju`. About 0.3 to 0.9 s, then shared for two weeks unless a part failed.
- **Direction** needs `oneway_dir` to agree with `dir_travel` and how the line is drawn. In a 4,000-address sample all 1,595 one-way answers agreed; 5 more say only "One-way".
- A boulevard is two one-way roads side by side: "divided", never "one-way". Where roadways run side by side the street's length is not given.
- **Never call a street quiet or low-traffic** because it is one-way or short.
- **Permit parking**: buffer "Y" means no signs on that street; people there may buy permits for the zone nearby. The list has no hours, and the City has no list of meters, so never say "free parking".
- **Garage** comes from the County card (1 to 6 unit homes). "None listed" shows only when the card says "0 cars". RentCast's rental listings have no garage or parking field.
- **Parking in the listing** (`shared/listingParking.ts`, December 29, 2026): quoted word for word from the saved listing, never sorted into types, and labeled as the seller's or landlord's claim. "Not mentioned" shows only when a listing page was read. No new lookup.
- **Split-face block**: the County card says only "Masonry", and only 13 City permits name it (December 29, 2026). Say it only where a permit does.
