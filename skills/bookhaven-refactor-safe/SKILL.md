---
name: bookhaven-refactor-safe
description: Incrementally refactor BookHaven without changing the established user experience or production release.
---

# Bookhaven Refactor Safe

Verify exact main revision and isolate a worktree/branch before editing. Preserve the package ID, signed release descriptor, DB keys, art/anatomy/anchors and all current behavior. Use small extractions with characteristic tests before changing logic. Run npm run verify and compare main and candidate on same tool versions and fixtures. Reject regressions, avoid cosmetic module splitting, record unresolved work. Do not merge or deploy without separate approval.
