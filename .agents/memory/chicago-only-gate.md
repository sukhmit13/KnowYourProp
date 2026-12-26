# Chicago-only gate

Owner's rule: an address outside the City of Chicago gets no report and no sections.

- `server/chicagoGate.ts` decides. The city in an address is the post office's name: parts of Burnham, Norridge, Bedford Park and unincorporated Cook County are mailed as "Chicago". The City's community area map decides first; when the map and the name disagree, the County's address file (`78yw-iddh`, `inc_muni`) does. An address across the street is never used as evidence, because the limits often run down the middle of a street.
- Checked in the address lookup and again in `POST /api/runs`, so no page can create such a report another way.
- A saved report outside the city shows `OutsideChicago` instead of its sections. Nothing is deleted.
- When the county does not answer, the lookup says so; it is neither a yes nor a no.
- Only addresses at or beyond the city limits need the county request.
