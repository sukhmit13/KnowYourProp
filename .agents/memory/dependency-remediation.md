---
name: Dependency remediation
description: Why the brace-expansion dependency uses a narrowly reviewed depth-guard fork
---

Keep the guard-only `braces` replacement until upstream protects both input parsing and exported AST walkers against excessive nesting.

**Why:** Upstream had no patched release for the stack-exhaustion finding, and the latest consumers still depended on it. The replacement was selected after reviewing its source diff against upstream: changes were limited to nesting-depth guards, rather than unrelated functionality. Replacing the entire CSS toolchain was unnecessary.

**How to apply:** Do not remove this replacement during dependency cleanup solely to simplify overrides. Prefer an official patched upstream release when available, and retain tests covering both deeply nested strings and caller-supplied ASTs; a string-length limit alone does not address this vulnerability.
