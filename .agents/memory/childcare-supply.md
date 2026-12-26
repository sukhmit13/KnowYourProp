---
name: Childcare supply and the desert line
description: Where childcare slots and the childcare desert line come from, and what must not be claimed
---

Slots and children under 5 come from Illinois Action for Children's yearly workbooks (`server/childcareSupply.ts`), found by name on their data page and checked every 14 days. The owner supplied this source; ZIPs and neighborhoods must both use it.

**Why:** Neighborhoods used to switch to the State data hub (IECAM), which counts far fewer centers (497 against 760). That alone labeled 16 neighborhoods deserts that are not, Lake View and Lincoln Park among them.

Only one cut-off is published: more than 3 young children per licensed slot (Center for American Progress). "Underserved", "adequate" and "plentiful" were the site's own and are gone; do not bring them back or call them published. `shared/childcareDesert.ts` is the only place that decides.

Before- and after-school slots are left out, as that method does, but only where centers report ages, so supply is still somewhat high. Slots are not openings.

CAP's 2026 study replaced areas with a 20-minute drive around each family. It gives a better answer for one address, but needs every provider's address and capacity, which we do not have as data. The State's provider lookup (sunshine.dcfs.illinois.gov) has an Export button; whether it carries capacity is not verified.
