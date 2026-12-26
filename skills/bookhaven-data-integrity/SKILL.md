---
name: bookhaven-data-integrity
description: Review import, storage, recovery and migration of BookHaven library files and reading progress.
---

# Bookhaven Data Integrity

Keep durable metadata and binary stores separate; preserve old book IDs, pdf/text/comic keys and reading progress. Reserve new media IDs in import-journal before writes; cleanup only reserved, unreferenced entries and never a damaged shelf. Validate quota, malformed state, interruption, cancellation, duplicate content, pending journal, and cross-session uncertainty. Do not delete real libraries for testing. Cross-IDB journal is compensating, not ACID.
