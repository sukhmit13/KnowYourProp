---
name: Design pass backlog
description: What to settle in the full UI/UX design pass that follows the section reviews; add inconsistencies here as they are noticed.
---

> Report header: BUILT 2026-12-26 (`ReportHeader.tsx`, `ReportSearch.tsx`, `reportSearch.ts`, `shared/propertyName.ts`, `server/rearBuilding.ts`). List price sits in the Listing box, property taxes stay out. The label moved to the row above the sections. New sections need everyday search words in `SECTION_WORDS`. Still open: the "Drag to reorder" strip, the print box does not close on Escape.

**User (December 2026):** the site still has remnants of inconsistency. During the
section reviews, update each section in kind with the current design. One full
UI/UX pass follows once every section is done.

## To decide in the pass

- **Subsection display rule.** Approved; see `subsection-display-rule.md`. Apply it to the
  sections finished before December 25, 2026.
- **Collapsible subsections (user's idea).** Decided by rule 3 of the display rule. It narrows the
  current rule in `report-section-hierarchy.md`, which keeps numbered subsections
  open under their row. Decide it once for the whole report, not per section.
  Settle with it: what starts open, that a closed subsection still shows its count
  or status, that problems needing attention never start closed, and that print
  and jump links open what they need.

## Noticed so far

- Phone width: long section one-liners wrap to one word per line beside the badge.
- Several different expand/collapse styles are in use across the report.

### Incentives (noted December 25, 2026; not fixed)

- Groups use a colored count box and capital-letter label, not numbered subsection headings.
- Each group and card has its own open/close arrow, separate from the shared control.
- The three number cards have uneven insides: two carry a chip ("Verify to claim", "No fit"), one does not.
- Every program is its own tall bordered card with a colored edge, so 44 programs make a long scroll.
- Badges say the same thing in different words: "Eligible Tract", "In Zone", "In TIF District", "Potentially Eligible".
- The header badge counts "eligible" while the line beside it says "likely relevant".
- "Couldn't Check" cards sit under "Needs confirmation, may qualify". A failed lookup deserves its own message.
- Sources are repeated on every card instead of once at the end of the section.
- Some cards name the source twice: a link, then a line of text.
- Lists use half the width when there is only one, leaving the right side empty.
- CDG and ADU draw their own inner tables, unlike the other cards.
- The Not Applicable list is now about 50 programs. It starts closed, but needs a shorter form.
- The HomeGrown card is much longer than any other card when open.
- "One Thing to Confirm" questions repeat (planned work, budget, how long empty). Three optional questions could answer most of them at once.
- Phone: the one-liner wraps in a narrow column, type labels and badges wrap onto their own lines, and the report assistant button covers badges.
- The left indent wastes width on phones.
- The closing disclaimer is larger than the card text above it.

### Project Use Analysis (noted December 26, 2026; not fixed, look when that section is reviewed)
- `RunDetail.tsx` still compares the chosen use with names the City list does not have: "Grocery Store" (the list says "Grocery Store / Supermarket"), "Hotel", "Bar / Tavern", "Auto Repair Shop", "Auto Body Shop", "School (Private)", "Senior Care Facility". Those panels may never open.
- Fixed December 27, 2026: the "Change use" picker is now searchable by the everyday names too (`searchUses` in `shared/projectUses.ts`). The two pickers still list different names when nothing is typed; the new opening questions should settle that.
- The highlighted row in the use picker is pink, which reads as an error.

### Transit Access (noted December 26, 2026; not fixed)
- Two list styles for the same thing: stations and routes sit in one block, their ridership in another, so each name appears twice.
- L ridership uses a gray panel, Metra ridership a white card, the 2018 station survey and street traffic colored blocks. Four looks for the same kind of number.
- Colored blocks carry no meaning: the 2006 Metra baseline is green, which reads as good.
- Ridership changes are green or red pills. A rise or fall is a fact, not a verdict; the rule for rank is neutral slate.
- The 2018 Metra survey block has no numbered subheading.
- The Metra fare zone note is set in italics in a shaded box, unlike other notes.
- Two bus lines share near-identical blues in the trend chart; the two Green Line stations differ only by a dashed line.
- Median and system average labels overlap when the two are close.
- The header badge gives a verdict ("Moderate access"). Settle with the section one-liner idea.
- The first glance card repeats bus information in three lines while the other two have two.
- Phone: number blocks stack full width and make a very long section; the report assistant button covers the traffic block.

## Neighborhood & People: Daytime Economy (noted, not fixed)
- "Jobs by Industry" renders its chart title larger than the other chart titles in the same panel, because it is a paragraph and picks up the section's paragraph size.
- On a phone the industry name takes most of the row, leaving a very short bar.
- On a phone the change table scrolls sideways, with no hint that more columns follow.

## Mortgage & Lending Market (noted, not fixed)
- Mortgage rate sits in a white card compared with today; the HELOC and home equity rates are dark blocks below it. Three rates, two looks.
- Lender names mix ALL CAPS and normal case, as the federal list gives them.
- Discovery's lender and ethnic trend pages use different heading fonts and sizes.
- "Loan product type" labels show the federal wording ("Conventional:Subordinate Lien").

## Neighborhood & People: Voting, Languages (noted, not fixed)
- "Presidential Elections" and the ballot question title render larger than "Top Languages at Home": the paragraph issue again.
- On a phone the citywide margin and turnout columns nearly touch.

## Summary cards, whole report (surveyed December 26, 2026 on reports 204 and 9001; not fixed)

The owner wants one consistent card system. They named this as a problem across the whole site.

**Across all sections**
- **Color has no single meaning.** Indigo, dark, slate, green, orange and red are used for verdicts in some sections and decoration in others. Settle this first; most of the rest follows from it.
- **Two near-black colors** ("dark" and "slate") do the same job, often side by side.
- **Number sizes:** 36px in most sections, 42px in Project Use, Crime and News, 46px for some cards in Property Taxes, Schools, Entertainment and Market, 35px in Market, 24px for text answers.
- **Heights** run from 68px to 170px. **Cards per row** run from one to five.
- **Third line of text** is missing on some cards and present on others, sometimes within one row.
- **Missing values** show as a dash on a full-size colored card. "Unavailable", "None in the record" and a true zero look too alike.
- **Not every section has cards**, and the rule for when to use them is only "when worth a glance".
- **Big numbers outside cards** in Zoning, Development Potential, Permits, Transit and Market use other sizes (26 to 38px).
- **Units** are written several ways: "734sf", "/mo", "1 MI", "WITHIN 1 MILE".

**By section**
- Zoning History, Parcel & Building, Valuation: no summary cards.
- Zoning: "Rezoning" is red, though it is a step to take and not a failure.
- Project Use Analysis: 42px cards with no third line.
- Incentives: two cards carry a chip, one does not. "Not applicable" is slate here.
- Property Taxes: first card is larger than the other two. Its long ratio label often shows only a dash.
- Historic: four "No" cards in a row where one line would do.
- Development Potential: dark, indigo and slate with no meaning; "Zoning maximum" and "Unused floor area" repeat one number on vacant land.
- Rental Market and Short-Term Rental: the same three colors, used only for variety.
- Schools & Childcare: two dark cards on top leave an empty third place; the cards under Childcare are slate. The desert label shows in the card and again in the bar below it. Project Use Analysis for daycares: long uppercase chips under the three count cards. On phones the section summary wraps to many lines beside the count chip (every section does this).
- Entertainment & Culture: first card larger; "licence" should be "license".
- Permits & Violations: orange and red do carry meaning here, beside dark, indigo and slate that do not.
- Ownership & Title: the only section with a special "debt" color; the tallest cards.
- Safety & Crime: cards were always red, whatever the count; now slate because a rate is not a verdict. On a phone the comparison pill wraps to two lines, and the types list is long once opened.
- Transit: see above; "2006 baseline" is green. Street traffic and the station survey have cards, L and bus ridership do not.
- Mortgage & Market: twelve cards in five rows and three number sizes. "Originated" is green, "Denied" is slate.
- News: red card for low activity.
- Nearby Development: one full-width card, then two, then four. Its permit counts and Corridor's use different areas and dates, so they look like they disagree.
- Professional Record: the date range is smaller than the numbers beside it.
- Neighborhood & People: rows of two and four in one section; the voting label is text at 24px beside a 36px number.

## Active Listing against other sections (noted December 26, 2026; not fixed)
- Cards say "Claimed" in a small chip on top. No other section uses that chip.
- The first card is larger (46px against 36px). Two cards are plain indigo; the orange one repeats a row of the table below it.
- A gray status bar with a pill, source link and "Re-check now" opens the section. Other sections have no such bar, and theirs says "Try again" or has no button.
- The status shows three times: section line, badge and pill. The pill is near-black when unlisted while the badge beside it is indigo.
- Badge words are its own: "UNLISTED", "1 differs from records". Others use counts or "None found".
- "Claims checked" rows do not name the claim ("1900" does not say "year built"); rows elsewhere have a label or a table heading.
- Result chips (MATCHES, DIFFERS, CAN'T CHECK, PERMITTED) are a fifth chip style, wider than chips in Permits or Incentives.
- Dates mix 2026-08-28 with Dec 26, 2026. The rest of the report writes months.
- Long list: "Show all 7 highlights →" is a small capital-letter link here; other sections use the shared "Show all N" button (`Long.tsx`).
- Highlights and disclosures are two-column dot lists; other sections use rows or tables.
- A gray "This is the seller's side" box sits above the source line; other sections put the caveat in the source line. The source line prints the whole web address.
- With no listing the section cannot be opened, but its status bar and button still show under the closed row.
- On a phone the one-liner wraps to one word per line beside the badge, and the Report Assistant button covers the result chips.

## Feedback to design for
- **User:** people who tried the site say it has too much data, is overwhelming and maybe too busy. The interface may need to be redone. Keep it easy, user-friendly and built around the person's workflow.
- The order the user wants: address, a couple of questions, the one-page Insight Report, then the sections as evidence. See `insight-report-context.md` sections 11 and 13.

## Report header
- **User:** "we should relook at the header too once we identify how we're going to redo the funnel and the report." Do it after the funnel and report redesign is settled, not before.

## Section eye and drag controls
- **User:** does not understand what the eye does, since the section "just stays in place".
- Done (user approved): the eye is now "Remove from my report". It takes the section off the page, numbers close up, and "Removed sections" at the bottom adds it back. Order and removed sections are saved with the report (`runs.section_layout`), so other devices and shared links follow them. A shared link names what was left out and cannot change it. "Reset order" no longer brings removed sections back.
- Not done: the print window's own checklist still lists removed sections (they do not print). See `print-layout-direction.md`.
- For the design pass: shared-link readers still see the drag handle and "Reset order"; their changes last only on their own screen.

## Nearby Construction
- The distance switch has ½ and 1 mile here; other sections use different distances and switch styles.
- On a phone the section one-liner is squeezed into a narrow column by the badge beside it (shared header, every section).
- Project type and distance text are larger than the status line under them; other lists do the reverse.
- "Show all" uses an arrow, closed lists use a down mark.
- Contractor and architect names show last name first, as the City files them; Professional Record tidies them.
- The 1-mile summary line and badge do not follow the ½-mile switch.

## New Businesses Nearby
- Same squeezed one-liner on phones, and the summary line and badge do not follow the ½-mile switch.
- The status line runs its facts together with no divider; the address is larger than the business name (every business list).
- Year tables scroll sideways on a phone with nothing to say so.
- Filter buttons here, a segmented switch above them: two styles of control in one section.
- Several tables in one section; the design pass could fold the types and neighborhood tables behind one area switch.

## What's Nearby
- Same squeezed one-liner on phones; the address is larger than the name, as in every business list.
- Cards in the first and third parts, a table in the second; the yearly table scrolls sideways on a phone with nothing to say so.
- No summary cards, and the badge shows only the park distance.
- The source text at the end is long: five paragraphs.

## Overall theme (user, December 26, 2026)
- **User:** the site is "too overwhelming and a little complicated. We need to make the UI/UX a lot easier to understand. I don't know about compacting the data, but we have to get the same information across without it being so overwhelming to read for every subset."
- Direction given to the user: do not squeeze more into less space. Each section opens with the one thing that matters in plain words; the detail stays one click away and nothing is lost.

## Header ideas (user, December 26, 2026; not approved, nothing built)
- **User:** the header is crowded. TIF and tract do not matter "unless it's a commercial property". Maybe the second line is dynamic, or not needed, "but I like the idea".
- Proposed: address, then one plain line (what the property is, year built, size, zoning, neighborhood). Tract leaves. TIF and Opportunity Zone show only when yes and the plan is commercial or development, with the TIF end date. Fewer buttons. Shrinks to one row on scroll. One warning only for an open problem on record.
- **User's changes (version 2, final look not approved):** one compact header for both the top of the page and scrolling: address, what the property is, zoning, neighborhood, planned use. "Get rid of at least the built year. I don't think that's very important." Keep the neighborhood. Square footage only if it can be reconciled.
- Square footage recommendation: leave it out. The County measures the outside of the building, listings use their own figure, and they need not match. A size comparison belongs in Parcel & Building.
- "Coach house": the County lists each building on a lot but not where it sits. The City's Building Footprints (`syp8-uezg`) show whether the smaller one is behind the other. Say "coach house" only when both agree, otherwise "second building".
- **User (version 3 ideas, not approved):** Collapse All, Share, Print, Save PDF and Find Section "just seems crowded at the top". "Could we just make my logo the hamburger instead of having the hamburger lines there?"
- Version 3 proposal: two buttons. "Sections" holds find, jump, open all and close all. "Share" holds copy link and print or PDF. A star by the address saves in one click, then offers a label. Logo, name and a small arrow are one menu button with Home first, since people expect a logo to go home. Today the report's logo does nothing when clicked, and a phone shows two menu icons (top bar, then again in the side panel). On a phone the menu must keep New Analysis and Previous Runs.
- **User (replaces versions 2 and 3, version 4 not approved yet):** "I still like the old grid that we had... I'm not really saying that we should get rid of that grid." Find: "just like a magnifying glass" in the top right, "smart enough to search not just for the section but for anything, then get me there. They could say 'rent,' and it should go to the rental section". "The share function also could be elsewhere." "East Village, West Town, I like that. It should be like Bucktown, Logan Square, or whatever the appropriate neighborhoods and subneighborhoods are."
- Version 4 proposal: grid of Property, Neighborhood, Zoning, plus Planned use and TIF only when they apply. Magnifying glass alone in the corner; star and share icons beside the address (share holds copy link and print or PDF); "Open all sections" sits above the section list; logo is the menu. The grid folds away on scroll.
- Search today matches only a hand-typed list of labels ("foreclosure" finds nothing). Proposed: section and subsection names, everyday synonyms, and the saved report's own content, searched in the browser with no AI or outside call. It must open closed rows, "Show all" lists and tabs before jumping, and say when sections are still loading.
- Neighborhood: City neighborhood first, then community area, each from the official City maps; show one name when they match.
- **User on version 4:** "Much better... Everything else, I think, looks really good there for the proposed ones." Two changes, both in version 5: (1) show the smaller neighborhood with the larger area, for homes and commercial alike; (2) title case in every header, with "&" for "and": "Two-Flat & Coach House". "That should be our theme throughout any type of header."
- **Neighborhood naming rule (user):** "if there is no subneighborhood that we can clearly attach to it, then maybe we just leave it as is, just stating it's in West Town." So: City map name (`y6yq-dbs2`) where it gives a smaller one, then the user's own boundary below, otherwise the larger area alone. Never pick "the nearest" name: for a Claremont Ave address that gives United Center.
- **Ukrainian Village, from the user:** Grand Ave up to Augusta Blvd, Western Ave to Ashland Ave; north of Augusta starts Wicker Park / East Village; nothing north of Grand is United Center. The City map draws it only from Chicago Ave to Division St and leaves Grand to Chicago Ave as plain "West Town", so the user's boundary fills that strip. Where the City already says East Village, keep it.
- Checked Dec 26, 2026: in 58 of 77 community areas the City map has no smaller name (Chatham, Uptown, Avondale, Bridgeport), so those show one name.
- **West of Western Ave.** User: "West of Western on South of Chicago... is just kind of considered the Smith Park area. That's how people talk about it." The City map has no Smith Park. Checked against the map: north of Chicago Ave up to Division, Ukrainian Village runs west to about Rockwell (2600 W), then Humboldt Park. South of Chicago Ave, Western to about Rockwell is unnamed "West Town", then Humboldt Park. The park itself (2526 W Grand) sits in that unnamed strip. So "Smith Park, West Town" = south of Chicago, Western to Rockwell, inside the West Town community area. Rockwell as the west edge comes from the City map; the user has not confirmed it.
- Order of the rule: (1) smaller name on the City map; (2) the user's local boundaries, only where the City map has no smaller name; (3) the larger area alone. Boundaries live in one short list so more can be added.
- **FINAL neighborhood rule, replaces the local boundaries above.** User: "I don't want to make up my own rules... we should go by whatever the city says, but I'm just giving you a frame of reference". So: City neighborhood map name, then the community area; one name when they match. No local boundary list, no Smith Park, no "nearest". The user's street boundaries are only for checking.
- Checked Dec 26, 2026: the portal map (`y6yq-dbs2`), the City map server's Neighborhoods layer (ExternalApps/operational 82, 98 areas) and the `neighborhood` field on City business licenses (`uupf-x98q`) all use the same names. 522 N Claremont is "West Town" in both maps. No City or County dataset turned up with Smith Park as a neighborhood; the County's neighborhoods are assessment codes, not names. Version 6 of the header drawing shows this.
- **Version 7 (replaces 6):** the user noticed versions 1 to 6 dropped "Chicago, IL" and the ZIP. That was a drawing mistake, not a decision; the listing status line had been dropped by mistake too. Both must be in the built header: street address large, then "Chicago, IL 60612" and the listing status on a small line under it. While scrolling only the street shows.
- **Version 8 (replaces 7).** User: "The address should be on one line. The listing status should be in the little table below if we're going to keep it." and "I like the way the existing one shows the address. It's everything after that that we're going to change." So the address keeps the live style exactly (blue dot, `formatAddress` output such as "522 N. CLAREMONT AVE., CHICAGO, IL 60612", same type), on one line, also while scrolling and on a phone (star and share move to the top bar there). Title case applies to the grid values, not the address.
- Proposed: a Listing box in the grid only when there is something to say (for sale, for lease, under contract, sold in the past year), linking to Active Listing for price, source and date checked. No box when no listing is found.
- **HEADER APPROVED (Dec 26, 2026).** User on version 8, with the Listing box only when there is a listing or recent sale: "All right, let's go with that. I like it." Build it with the funnel, not before.
- Save and Share: the user asked whether the star is obviously Save, and suggested hover text. Proposed: on a computer, a small word beside each icon ("Save", "Share") plus hover text; on a phone, where there is no hover, icons alone with spoken labels, and a short "Saved to your favorites" message after tapping. The star fills in and reads "Saved" once saved.
- User asked whether list price and property taxes belong in the header "or are we starting to crowd it again?" Proposed, not approved: asking price goes inside the Listing box ("For Sale, $525,000"), no new box; property taxes stay out, because the bill reflects the current owner's exemptions and needs context. Taxes lead the Property Taxes section and are a candidate for the Insight Report. Test for any new header item: does it identify the property, or is it a finding?
- Section headers on a phone: the dark status badge covers the section name, and the one-line summary is squeezed into a one-word-wide column (seen on Active Listing at 390 px).
- Phone width (390): a long section badge covers the section title and squeezes the one-liner to one word per line. Seen on Business License History.
- Business License History: the section title says "at This Address" but the parcel's other addresses are searched too.

## Maps (observed December 26, 2026; proposals, nothing approved or built)
- **User:** "is there anything else that we can do aesthetically, from the map perspective". They also offered a competitor report to compare against (spot gaps, never copy).
- Report has one map (`PropertyMap.tsx`, Mapbox `streets-v12`). It draws up to five overlapping outlines at once (ZIP red, community area blue, neighborhood green, ward purple, tract black), opens zoomed out to fit whole areas, and never draws the lot or the building. No section has a map of its own. The area page uses a different map (`AreaMap.tsx`, Leaflet with another tile style). The print page has a third style (`light-v11`).
- Proposed: open at the lot with its boundary and building outline; muted base style in site colors; one outline at a time, picked by the reader, area outlines off at first; one shared map style on every page.
- Proposed small section maps, only where location is the finding: Nearby Construction, What's Nearby, Transit, Zoning. Closed or loaded only when opened, so load time does not grow. The list stays the source of the facts.
- **3D idea (user):** a simple 3D model for Development Potential, "adding an addition or things like that... Maybe that's something that we add later on if it'll make the report more effective." Later, after the sections.
- 3D data check: City Building Footprints (`syp8-uezg`) has 820,456 active outlines, last edited August 2015; only 427,924 (52%) have a story count. Both buildings at 522 N Claremont are outlined but with no stories. So outlines are usable with a date label, but heights need another source (County stories, or left out). Never draw a guessed height. Label the block as the zoning limit, not a design.

## Project use for homes (dropped December 27, 2026)
- **User decided against a home version:** "How is that different than development potential? ... They're not looking for alternative uses. They're going to select a different use other than a house." Project Use Analysis stays for business uses. The name search below was built.
- **User:** "does project use analysis just go out the window once it's residential, or do we still ask the question? ... you can't select single-family."
- Cause: two lists with different names. The opening questions offer "Single-Family Residential"; the report's own picker (`ProjectTypeCombobox`, `BUSINESS_USES`) shows the City's name "Detached House" and searches only the City name, so "single family" finds nothing useful. Same for "apartment" and "condo". `INTAKE_USES` in `shared/projectUses.ts` already maps the names but the report picker does not use it.
- For a home use, `projectAnalysisApplicable` is false (senior housing excepted), so the section has nothing to show. The answer still feeds the zoning check, incentives, Insight Report and valuation.
- Proposed: everyday name first with the City name beside it, searchable by either; homes grouped at the top.

- **User on design consistency (December 26, 2026):** "We can fix all of the design stuff, I guess, afterwards. We can create our rules. There are so many inconsistencies." Done early at their request: a use that is not allowed is red in the header and inside (row edge, number, title, badge); orange stays for special use and conditions.
- Places, Culture & Surroundings: the three culture number cards sit mid-section after Closest Places and repeat the headings' counts. Empty culture parts (no murals, no galleries) each take a full heading; consider one "none within a mile" line.

## Pictures (user ideas, December 27, 2026; later, not now)
- Lot photo: the user said it "just doesn't look that good". Order proposed: calmer labels and lines, then a sharper photo, then the 3D block model. Never an AI-made picture of the property.
- First-page map: "feels a little early 2000s". Proposed: a quiet light map style in the report's colors, with a slight tilt and 3D buildings. Before launch, after the Insight Report look is locked.
- Proposed: a Street View photo at the top of the report. Check the cost first.

## Report layout and later ideas (December 28, 2026)
- Nearby Recorded Sales sits inside "Mortgage & Lending Market". Proposed: its own "Nearby Sales" section near the top.
- Print choices proposed: the one-pager only, the one-pager plus the sections it uses, or everything. A full print runs past 130 pages.
- The State filing link on a sale opens raw data. It needs a readable page or a plain label.
- **Later, only if easy to pull (user: not a "move the needle" one): lead water service line.** One line saying whether the City's records show a lead line for the address, next to the lead line replacement program.
  - Covers only the line coming in from the street. City records do not cover the pipes inside, so copper inside does not rule out lead.
  - If the address is missing from the records: "likely lead, based on its age and the homes next door", never stated as fact, and not used when the building or its neighbors are new construction. The free City test kit is the way to confirm.
  - A search of the City's open data catalog found no dataset for this on December 28, 2026. The City has its own address lookup page.
- **Table headers stay on one line, always (user, December 28, 2026).** Shorten the words before shrinking the type, and check at 360, 768 and 1200 pixels. Every report table needs this check in the design pass.
- **Daycare price average is too broad:** the area average covers 23 neighborhoods, so it says little about what daycare costs near one address. Keep it for now, labeled as a wide-area average. Fix later: lead with prices that nearby centers post on their own websites, each with the center's name, "price confirmed on their website", the date checked and a link.
