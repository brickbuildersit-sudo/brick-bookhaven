# Logical-page seal protocol — host-only contract experiment

Scope: additive private test cut, not used by any APK, bridge or production source. The native transcript-v2 lab is deliberately smaller than deployed extraction. Actual native baseline CI passed on API35 user build at a9a5652403cb49fa528d08992eb0832e28f2d042 (run 52574355515), after preserving the earlier FD-ownership failure. V3 fixed-size historical witness experiment is separate.

## Why this cut exists

The existing product supports PDF 64 MiB, 1,200 pages; native extraction 100,000 source UTF-16 chars / 60,000 text items per physical page, OCR recognition equally bounded per region with at most two regions, up to 100 annotations × 4,000 chars. The v2 synthetic IPC envelope remains 16,384 bytes, and the smaller lab contract's 4 MiB source / 32-block record cannot represent every valid shipped page. Do not increase the envelope, truncate content, split the *physical page*, or serialize every accumulated page in one request.

The test receiver issues a unique stage token, bound to trusted entry/incarnation/source/sha/size/page-count/epoch. Source proof here is mocked as an already admitted native port; the 64 MiB boundary check is NOT a native file-open or PDF count proof. Begin reserves quota across sources, ordered canonical chunks contain at most 11,000 raw bytes, exact proposed base64 JSON envelope measured at ≤16,384 bytes. Each checked chunk is durable; byte-identical duplicate accepted, conflicting duplicate or out-of-order rejected. A staging token cannot be reused after cancel or lease epoch revocation. No incomplete page is visible.

Seal streams exact persisted chunks through SHA-256, verifies length, ordering and original logical page structure, then atomically inserts immutable-by-protocol page manifest/chunks, advances per-source cursor and removes staging. Receipt binds original source identity, logical physical page, bytes and digest; duplicate begin after uncertain seal acknowledgement returns same receipt. Actual process-kill rollback and restart/resume tests exercise host SQLite FULL/DELETE transactions. Read verifies the complete digest in a consistent transaction before returning chunks; the host experiment is not a native revocable streaming lease, and arbitrary privileged DB rewrite is outside this trust boundary. Corrupt chunk bytes even with recomputed per-chunk hash fail the logical-page digest.

This prototype budgets one logical page and parses it in memory, never the whole book. Its injected test quota is not a production memory/storage quota. Mobile implementation must stream strict token parsing/validation from staged chunks before sealing, use actual existing quota/disk reservation and native lease/revocation ports, without raising IPC bounds. Derived body bound accommodates existing per-region input plus inter-token spacing and optional margin folios; exact source identity, stable IDs, UTF-16 offsets, headings, confidence/null, region count and annotations are tested. This cut is not a general parser for all malicious PDFs; verify product compatibility, extreme valid cases, exact native source admission, quota races and streaming memory on actual Android before integration. No OCR inference performed here.

## Reproduction / observed host results

From repository root:
```sh
L=labs/native-durable-media/transcript-v2/chunk-seal
export TRANSCRIPT_SEAL_FIXTURES="$(mktemp -d)"
node "$L/product-fixtures.mjs" "$TRANSCRIPT_SEAL_FIXTURES"
ulimit -c 0
python3 "$L/test_contract.py"
```
Uses actual product classifier `prototype/pdf-audio.mjs` and `prototype/reader-document.mjs` on generated geometry, never user books. Pinned source hashes: 90000669ebea680a4ca2b118214c0a1b77967e53465e5fdfcf36b903efede5ec and 0314fbba024e1f5d9bbf16b60e73e25ef4de69e17bd692d60000c66e899d30de.

Observed 60 host checks PASS, SQLite 3.55.0. Native 100,000 UTF-16 chars including supplementary code point + 100×4,000 annotation chars yields 912,144 exact bytes in 83 chunks; 500 stable blocks yields 62,864 bytes. Two-column OCR classification 779 bytes, blank 153 bytes; original byte equality after seal and restart. No truncation, no request >16,384 bytes. Two actual SIGKILL rollbacks (chunk append and seal transaction); quota, invalid owner/size/page, stale token/epoch, conflict/reorder, duplicate JSON, corrupt digest and wrong physical page denied; existing valid pages retained. Android, real OCR pipeline, native 64 MiB proof, actual product integration and device quota/performance NOT_RUN. No gate-score or official release claim.
