# Rents are split by home type

The owner asked for two tables in Rental Market: apartments (studio to 5 bedrooms) and single-family homes by bedroom count.

- **Apartments** (`shared/rentByType.ts`): sorted from the saved listings within 0.75 mile, so no extra lookup. RentCast types Apartment, Condo and Multi-Family.
- **Houses** (`server/houseRents.ts`, `/api/rentcast/houses`): two RentCast lookups per area of about 0.7 by 0.5 mile, kept 14 days and shared. RentCast calls some two-flat units houses, so each address must be a detached-house class in the County's records.
- The property's own community area comes first, because rents change across a neighborhood line. Three or more houses there (five for apartments) are used alone, reaching up to 3 miles inside the area and back a year. Otherwise the search takes in the neighborhoods around it, and the row says some are outside.
- Every row opens to the addresses behind it. Apartment listings saved before this change carry no neighborhood until they refresh (14 days).
- Bath count matters as much as bedrooms (the owner's rule). Each size is split by full baths when a count has three or more listings, and half baths stay with the full baths below them. A single home uses the rent for its own bath count when there is one. When there is not, the first card says how many baths those houses usually have and how many this one has. In a two-flat the County's baths are for the whole building, so they are not used.
- One or two listings are never shown as a rent: the row says "Too few to say" and still lists the addresses.
- RentCast keeps an ad "Active" for years if it stays online, at its old rent. Anything listed more than 365 days ago is left out of both tables. No repeat ads (the owner's rule): the same unit number in one building is one home at its newest rent. An ad with no unit number is dropped when a numbered ad in the same building matches its rent, beds, baths and size. RentCast's own ZIP medians cannot be filtered this way.
- Townhouses are in neither table. RentCast's ZIP medians mix every home type, so they are a fallback only and are labeled that way.
- The calculator, header and first card use the property's own kind.
