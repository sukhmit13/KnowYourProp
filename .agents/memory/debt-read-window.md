---
name: Debt read-window ingest
description: OCR only post-sale-window recorder docs; pre-window docs are index-only stubs. Guardrails that must not be "simplified" away.
---

The debt-only read window starts at `saleAnchor − 6 months`; older ordinary debt instruments may be index-only. Historical claims are a deliberate demand-driven exception.

**Why:** the resolver clears everything before the genuine sale anyway, and the sale anchor comes free from the assessor Sales section (no OCR). This cut first-build time roughly in proportion to pre-sale history length.

**How to apply / non-negotiable guardrails:**
- Buffer reaches BACKWARD 6mo — the purchase-money mortgage records around (often before) the deed; a strict "after sale" cutoff drops the current first lien.
- Tax / in-rem liens survive a sale → always fully ingested even pre-window.
- No genuine sale anchor (or unparseable date) → no cutoff, full ingest.
- Unknown/garbled index date → read the doc, never stub.
- The window is a DEBT-engine optimization only: `ingestParcel(pin, { alwaysRead })` is the demand-driven union hook for other sections (companion-parcel deeds, ownership history) — the window must never block them.
- Cached extractions are always used, even pre-window (free, better data).
- Downloads run on 4 parallel recorder pages sharing a queue; if ZERO workers can open ResultByPin, downloadParcelDocs THROWS (an empty "successful" download would build a falsely clean snapshot).
- Stubs flow through reconcile/resolveState as historical/resolved-by-sale (null borrower ⇒ cleared; pre-anchor distress ⇒ resolved) — verified by script/test-debt-window.ts.

Historical lien/judgment/levy/proceeding documents must be read when their identities and underlying claims are needed for display, even outside the debt window.

**Why:** The user requested specific explanations for historical “Lien” and “Judgment” entries. Index-only labels cannot establish what those filings concern.

**How to apply:** Upgrade legacy claim extractions once, share completed cached reads, and leave old mortgage/deed optimization intact. Do not interpret this display-driven reading exception as a change to enforceability or sale-clearance rules.
