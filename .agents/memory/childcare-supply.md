---
name: Childcare supply and the desert line
description: Where childcare slots and the childcare desert line come from, and what must not be claimed
---

Slots come from the State's daycare license list (`server/childcareProviders.ts`): the Export button on the DCFS provider lookup page returns every current license with address, ages and daytime capacity. The Census address service places them in batches of 250 (larger batches hang); County address points place the rest. Checked every 14 days. Children under 5 are Census counts from Illinois Action for Children's yearly workbooks (`server/childcareSupply.ts`).

**Why:** The owner asked for the most recent and most accurate source. In December 2026 the State list (778 centers, 58,735 slots by ZIP) agreed with IAFC's June 2025 count (756 and 57,263), is current, and has addresses. IAFC is a sound cross-check. The State data hub (IECAM) is not: it shows 497 centers, almost exactly the 492 that IAFC says reported slots by age.

Only one cut-off is published: more than 3 young children per licensed slot (Center for American Progress). "Underserved", "adequate" and "plentiful" were the site's own and are gone. `shared/childcareDesert.ts` is the only place that decides.

Limits to keep stating: slots are not openings. Centers licensed only for ages 5 and up are left out, but the State does not split capacity by age, so mixed centers still count in full. Lake View, Rogers Park and New City sit close to the line.

**Owner:** the difference between a daycare center and a home daycare matters both to a family moving in and to someone opening one. Always show the two apart, and call them "centers" and "home daycares", not "family homes".

**Privacy:** family daycares are people's homes, and the built file is in a public repository. It holds no name, street address or phone for them, only area, a point rounded to about 100 yards, and slots. Never list them by name.

CAP's 2026 study uses a 20-minute drive around each family. The page shows slots within 1 mile of the address, with no ratio, because children within a mile are not counted by any source used here.

Prices (`server/childcarePrices.ts`): averages by age from Illinois Action for Children's yearly "Report on Child Care in Cook County", read from the newest PDF linked on its site, checked every 14 days. They are published for three parts of Chicago only. Always say so; never present one as a nearby daycare's price. The report is marked "All rights reserved": the numbers are credited and linked, and the owner is to ask the publisher before launch.

Posted prices (`server/daycarePosted.ts`): what the 10 closest licensed centers within a mile post on their own websites, shown under each name. **User:** "we have to double and triple-check to make sure that everything is accurate if we're doing AI searches... we need the source, the links". Three checks must all pass, and none may be loosened to show more prices:
1. Code finds the exact amount, age group, period and terms close together in the page text the fetch tool returned.
2. The website is the center's own (never a directory such as Winnie) and gives this street address, not another branch's.
3. A second model reads the page without seeing the first answer and gives the same price, days per week and years.

"No posted price found" is never "does not post one". A failed lookup says it could not be checked and is not kept. Lookups start only when the owner opens Schools & Childcare (or Competitors for a daycare), are saved per center for 60 days and shared by every report. Home daycares are never searched. No neighborhood average is shown: too few centers near one address post prices. First live run (522 N Claremont Ave, December 27, 2026): 0 of 10 shown for $0.48. Nothing wrong was shown, but price pages at two chains were found and never opened, and one page did not repeat its street address. The lookup now opens a page it names, and matches a chain's price page to its branch by the branch in the web address (`branchOf`). Footers that list every branch are why counting addresses matters. The second run opened both chains' price pages but not the page that tied them to the address, so a branch name the site writes right before the address now counts too (`labels`). `npx tsx scripts/daycare_price_test.ts "address"` prints results and cost; the log gives the reason each price was left out.

Dates (**user:** "We got to make sure that we're not pulling wrong rates, or at least assign dates to them"): every price shows the dates its page gives, or says the page gives none. Rates that start later are labeled "Upcoming price, not in effect yet" (`notStarted`); on December 27, 2026 one center already posted March 2027 to February 2028. Rates from before last year are left out, and so is an undated page that only mentions past years.

Prices: the closest centers' own posted prices come first in Daycare Prices. The Illinois Action for Children figure is an average for one of three parts of the city (North & Northwest is 23 community areas), so it is labeled as an average for comparison and lists its areas. Printing waits for the posted-price check when the owner prints with Schools & Childcare selected.
