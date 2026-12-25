---
name: Subsection display rule
description: DRAFT, awaiting the user's approval. One way to display every report subsection; to be used in the design pass and, where it fits, during section reviews.
---

**Status: draft.** The user asked for one rule for how every subsection is
displayed (December 2026). Details below are proposed, not yet approved.

1. **Heading.** Number, name, a short count or scope, then a full-width line. Every
   heading has all four. One name per thing: a row inside never renames it.
2. **Order inside.** Number cards first, only for figures worth seeing at a glance;
   then the table or chart. Sources once, at the end of the section.
3. **Open or closed.** Current facts and anything unresolved are open. Closed rows
   are only for older, resolved or raw document lists.
4. **A closed row tells you what is inside.** Kind, count and status, such as
   "2 lis pendens, 1 tax lien · All released". Never just "Older filings".
5. **Long lists.** Most relevant five first, then "Show all N".
6. **Nothing to show.** "None found", "Could not be checked" and "Loading" are three
   different messages. A failed lookup never reads as none.
7. **One open/close control** across the report, the same arrow and position.
8. **Print and jump links** open what they need.

If approved, rule 3 replaces "numbered subsections should be visible ... rather
than individually collapsed" in `report-section-hierarchy.md` only for the closed
rows it describes.

**Starting point:** about 108 subsection headings in code. About 70 lack the line
and 24 lack the count or scope text. Five components plus RunDetail use their own
expand/collapse markup.
