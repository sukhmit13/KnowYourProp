---
name: SBA loan list
description: How SBA loans are collected, and what is left out of the counts
---

`server/sbaLoans.ts` keeps one list of Chicago loans (`server/data/sba_chicago.json`, not in the repo: it holds borrower names and addresses). It is checked weekly and downloaded again only when the SBA page links to new quarterly files.

- The files list **approvals**. `CANCLD` and `NOT FUNDED` loans (about 1 in 6 in Chicago) are left out of every figure; the count left out is in the footer. Never call the totals "closed" or "deployed".
- `COMMIT` means approved and not shown as paid out. `EXEMPT` only means the SBA does not disclose the status.
- The address is the borrower's. The project can be elsewhere; a county other than Cook is shown on the row.
- Columns are found by name, and a missing column is refused: the SBA has moved them before.
- A failed or short download never replaces the list.
