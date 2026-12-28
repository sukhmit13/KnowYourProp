# Rents are split by home type

The owner asked for two tables in Rental Market: apartments (studio to 5 bedrooms) and single-family homes by bedroom count.

- **Apartments** (`shared/rentByType.ts`): sorted from the saved listings within 0.75 mile, so no extra lookup. RentCast types Apartment, Condo and Multi-Family.
- **Houses** (`server/houseRents.ts`, `/api/rentcast/houses`): one or two RentCast lookups per area of about 0.7 by 0.5 mile, kept 14 days and shared. RentCast calls some two-flat units houses, so each address must be a detached-house class in the County's records.
- Each size uses the nearest search with 5 or more: 0.75 mile, 1.5 miles, 1.5 miles with the past year, then 3 miles. The row says which.
- Townhouses are in neither table. RentCast's ZIP medians mix every home type, so they are a fallback only and are labeled that way.
- The calculator, header and first card use the property's own kind.
