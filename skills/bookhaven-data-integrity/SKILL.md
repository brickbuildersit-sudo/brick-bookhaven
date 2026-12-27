---
name: bookhaven-data-integrity
description: Review import, storage, recovery and migration of BookHaven library files and reading progress.
---

# Bookhaven Data Integrity

Keep durable metadata and binary stores separate; preserve old book IDs, pdf/text/comic keys and reading progress. Reserve new media IDs in import-journal before writes; cleanup only reserved, unreferenced entries and never a damaged shelf. Validate quota, malformed state, interruption, cancellation, duplicate content, pending journal, and cross-session uncertainty. Do not delete real libraries for testing. Cross-IDB journal is compensating, not ACID.


## G05 exit evidence

Read the existing durability/ledger/receipt documents referenced by QUALITY-GATES.json before changing storage. Reuse native SQLite, IndexedDB and file storage rather than introducing a database. On a disposable lab APK/test device, use a deterministic phase barrier at reserve/write/verify/commit/cleanup; force-stop the lab package from outside its process, relaunch, and compare shelf, media hashes, cover and reading anchors. Repeat under two concurrent writers targeting the same account/book, duplicate reimport, cancellation, and low space. Desktop SQLite and fake quota tests narrow hypotheses but cannot prove Android filesystem/WebView restart. Measure actual available bytes with StatFs on the target volume; test insertion/quota failure in bounded disposable storage only, not by filling a personal device. Inspect SQLite integrity, transaction generation and orphan/referenced media; verify repeated recovery idempotent and old bytes retained. Reject ambiguous ownership, premature deletion or lost committed progress. Confirm package, serial and sandbox before any destructive command. Never clear app data to make a regression pass.
