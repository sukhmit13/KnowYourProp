# Environmental History

- Subsection of Permits & Violations, for every property type including homes. Kept apart from violations: a tank record is history, not a ticket.
- `server/environmentHistory.ts` reads five City files by address and within 330 ft: tanks `ug5u-hxnx`, cleanup letters and holds `6gqn-e2ij`, inspections `i9rk-duva`, permits `ir7v-8mc8`, tickets `yqn4-3th2` (this address only).
- The files hold names (respondent, applicant, facility, inspector, and inside free-text notes). Never select the name columns and never pass a note on.
- In the old Department of Buildings rows, `installation_date` is the PERMIT date, for a removal too. The note says which. Old permits and the later list describe the same tanks: compare counts, never add them.
- The City stopped updating underground tanks (file last changed Aug 2024). `server/stateTanks.ts` reads the State Fire Marshal's public search for this property only: one search, then a page per site and per tank still in the ground. It gives status, install date, walls and tests. Owner names are on those pages and are never read. The City's line stays only when it counts more tanks. Its search takes % as a wildcard; "56%Western" also finds "5600-16 S. Western".
- 439 of 1,112 cleanup letters do not allow homes. That is the strongest finding.
- Never say clean, never price a cleanup. One-letter ticket outcomes are left off, not guessed.
- `environmentFinding` in `shared/environmentHistory.ts` picks one insight by fixed rules, from records on the property only.
- "L" noise: the federal noise map says it "should not be used to evaluate noise levels in individual locations", so the report shows distance to the nearest "L" tracks and whether they are above ground (`server/lTracks.ts`, City file `xbyr-jnvx`).
