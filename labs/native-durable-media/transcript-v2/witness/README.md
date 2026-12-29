# Fixed-size historical cursor witness (isolated candidate)

Base: additive transcript v2 Android lab, revision f6e2e8ffa92668e5629762eeff1ce7deb377cc12. The optional witness files do not edit its build, API, data or schema in place. No product integration, deploy, release artifact or score claim. Actual v2 CI independently exposed PdfRenderer FD ownership failure; that correction is a separate cut.

## Purpose and limits

The v2 Android adapter reconstructs each historical cursor via prefix aggregation. An ordered 1,200-page traversal therefore repeats O(N²) work, even though storage is linear. This candidate stores exactly one fixed-size projected cursor and predecessor receipt per physical page; no repeated cumulative arrays. Each verified read queries current and preceding indexed witness and recomputes the candidate receipt and advancement against the page's strict document and exact source owner. The latest read/append binds the witness to the v2 authoritative head. Append capture occurs on the v2 head update in the same SQLite transaction; missing projection aborts rather than quietly falling back.

The migration is explicit and atomic: install and verify additive schema, scan original v2 records once in page order, parse typed JSON and recompute every receipt, backfill witnesses, match the authoritative v2 head and leave existing v2 records untouched. On malformed data or missing predecessor the transaction rolls back. Existing lab limits remain unchanged. The trust model is an isolated single-owner, app-private SQLite database with schema/owner admission, not cryptographic authentication against arbitrary privileged database-byte rewriting. Production multi-owner migration, leases, extraction engine and private source access remain separate tasks.

## Reproduction

From repository root on Linux with Python 3 and Java 8-compatible compiler:

- `python3 labs/native-durable-media/transcript-v2/witness/tests/sqlite_witness.py`
- Compile v2 pure classes and witness classes together; run `java -ea -Xmx32m -cp <classes> lab.bookhaven.transcript.WitnessVerifierTest`.
- `python3 labs/native-durable-media/transcript-v2/witness/android/stage-adapter.py labs/native-durable-media/transcript-v2/android/TranscriptSqlite.java <new-dir>` applies a pinned, fuzz-zero overlay to a copy, verifies before and after hashes; never edits baseline. Compile staged adapter, projection helper and v2 parser with Android SDK35 and existing StrictJson. Actual Android usage requires explicitly enabling witnesses before opening the transcript use case. The baseline build does not include this code.

## Observed synthetic host evidence

- JVM: 2,411 checks PASS; 1,200 historical reads, exactly 2,399 fixed-size witness fetches, corruption and wrong-owner negatives.
- SQLite 3.55.0: 25 checks PASS; 1,200 existing rows retain original bytes/head, indexed query plan uses composite primary-key identity and ordinal. Actual process termination rolls back backfill and append, corrupt receipt aborts migration. Missing predecessor and direct witness mutations rejected.
- Host-only 3 rounds / 3,600 samples per method: old prefix p50 389.927 µs, p95 858.752 µs; indexed witness pair p50 20.700 µs, p95 38.397 µs (95.53% lower observed p95, not mobile SLA).
- Staged optional Android adapter + real parser + projection compile SDK35 PASS. Android execution, actual database migration under Android kill/restart, device latency and extraction OCR quality NOT_RUN. Keep all original runtime failures in evidence.

Next gate: after baseline v2 native migration/restart evidence, build separately pinned candidate and run exact same 1,200-page fixture/migration, indexed history and negative rollback on an isolated Android user build, including bounded memory and device latency. No product activation.
