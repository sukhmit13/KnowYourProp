---
name: Exemption receipt evidence
description: County affirmative exemption statuses are distinct from published dollar amounts
---

Preserve exemption receipt separately from its dollar amount. An Assessor “Yes” is affirmative receipt evidence even when the amount is unpublished; a missing amount is neither zero nor evidence of non-receipt.

**Why:** Recent county exemption years can publish Yes/No statuses while older years publish dollar amounts. Numeric-only interpretation silently discarded affirmative recent-year evidence and made the report look as though exemptions were missing.

**How to apply:** Use explicit receipt status for counts, visible columns, and summaries in both website and exports. Keep unpublished amounts unknown and legacy numeric amounts intact. Never retrofit a positive status onto an older cached null without fresh evidence. Do not label the source amounts as EAV reductions without verifying their units, deduct exemptions a second time from billed taxes, or infer current-owner eligibility from historical receipt. If Assessor and Tax Portal differ, preserve the source-specific finding rather than silently replacing it.
