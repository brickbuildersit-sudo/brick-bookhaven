---
name: bookhaven-refactor-safe
description: Incrementally refactor BookHaven without changing the established user experience or production release.
---

# Bookhaven Refactor Safe

Verify exact main revision and isolate a worktree/branch before editing. Preserve the package ID, signed release descriptor, DB keys, art/anatomy/anchors and all current behavior. Use small extractions with characteristic tests before changing logic. Run npm run verify and compare main and candidate on same tool versions and fixtures. Reject regressions, avoid cosmetic module splitting, record unresolved work. Do not merge or deploy without separate approval.


## Remaining gate work (05/12/13/14/15/17/18/19)

At task start read `docs/QUALITY-GATES.json` (executable canonical inventory), the relevant evidence files, and [the gate workbench](../../docs/QUALITY-WORKBENCH.md). Route to the applicable project skills below; do not add a new skill when one covers the work. Pin the actual candidate, baseline, acceptance criteria, fixture hashes and tool versions. Use the evidence/lesson template in the workbench. A failed experiment changes the next hypothesis, not the gate. Never substitute mocked, desktop or emulator evidence for a physical-device criterion; do not lower thresholds after seeing a result. Keep independent review and promotion approval separate.
