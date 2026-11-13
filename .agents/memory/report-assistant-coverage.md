---
name: Report assistant coverage
description: Full report and questionnaire access, source paging, and honest unavailable-data handling
---

The Report Assistant and website chat must have access to every report section
and subsection, plus the initial property funnel/questionnaire.

**Why:** The user reported that chat previously had limited information and
explicitly requested complete report and questionnaire context for its answers.

**How to apply:** Send complete property-scoped source payloads independently of
accordion visibility, including current calculator inputs, all record rows and
qualifications. Do not substitute hand-written top-three summaries for source
access. Expose large payloads through paged section reads so context-window limits
do not silently discard later rows. Preserve an explicit failure when an answer
cannot read enough data.

Always attach saved questionnaire answers server-side, even when the browser
supplies report data. Role, transaction purpose, project use, description and
referral needs describe user intent, not verified property facts. Distinguish
current loaded data, saved snapshots, listing claims and user assumptions.

Missing, unloaded, inapplicable or failed sources are not affirmative absence.
Do not claim complete coverage for a saved-only context with missing sources.
Keep access owner-scoped before reading context or storing chat messages.

When users supply values in chat that can populate the cash-flow calculator, offer to apply them and obtain explicit confirmation in chat before changing calculator inputs.

**Why:** The user explicitly requested that chat-provided calculator values can update the calculator, but only after asking the user first.

**How to apply:** Treat extracted values as proposed user assumptions, not verified property facts. Show the fields and units to be changed, clarify ambiguous amounts or hypothetical scenarios, preserve unrelated inputs, and apply only the approved changes. Reject stale proposals rather than overwrite later manual edits. Calculator approval is separate from regenerating or saving a one-page report.
