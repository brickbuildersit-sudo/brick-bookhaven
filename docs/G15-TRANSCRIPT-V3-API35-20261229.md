# G15 native transcript V3 witness: actual API35 ABBA proof (2026-12-29)

Scope: isolated synthetic package, no production/main, user data, physical device or gate score. This lane tests the exact optional witness overlay over V2 native storage and Android's actual SQLite/PdfRenderer. Actual OCR inference is separately exercised in the bounded combined V2 lane below; the V3 1,200-page workload contains classified synthetic records.

## Retained negative and corrected run

Initial V3 CI [52577893942](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52577893942), exact 5d63d403b8426bba3bed8bc66f8200e6ca087b73, built successfully and booted API35, but exited preflight before installing APK or producing runtime JSON. Exact failed predicate UNKNOWN (no marker in initial shell). NOT_RUN native, not PASS. Corrected shell normalizes CR, checks exactly one expected emulator, API35 user build and account absence, keeps airplane mode/identity guard, adds explicit failing step evidence; no change to native source or limits.

Corrected actual [52578970234](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52578970234), exact 33e108860090ce2ba3a6c1ed56eb3d57099f2291, job 162690555871 PASS. Artifact 18167563898 ZIP SHA-256 c1c608335183bbb594006d9dffb04d22d8f7db8f0c7350a935aa6b09a11654c7 downloaded and hash verified. Exact installed APK SHA-256 6899e9932119534ab9ee1fa78a6aaa34659edbbb3f8d89b32e05417951cc1a8a, package org.brick.bookhaven.transcriptv3lab, API35 Play user-build.

- Actual PdfRenderer independently counted original synthetic PDF 1,200 pages (337,837 bytes, SHA ddbf11ca2c1d157ac097bd126920fd6d9e851f61245a377d55a32cc4c7448d98) and four-page controls.
- Seeded all 1,200 native V2 page rows. Actual V3 transaction migrated exact cursor witnesses, retained original V2 head and all original rows byte-identical, exact 1,200 witnesses. Actual post-migration append/replay and corrupt second V2 receipt rejected with rollback of V3 DDL/partial witness rows, retained original V2 bytes.
- Visible phase1 12 checks PID 2974; force-stop exact process, distinct PID 3909 and visible phase2 3 checks. All 4,800 historical reads across ABBA match exact original per-page documents and identical ordered receipt digest d75fce52b8906e2ccd85d8ab0923bd52963a2be79483785f91dc0badf7fd564c. Actual Android cold re-admission and original row equality verified.

## Actual device-emulator observations, not physical SLA

Same dispersed traversal (1,200 samples/block, all ordinals). Prefix aggregation A vs indexed cursor witness B:

| Block | Profile | p50 ms | p95 ms |
|---|---|---:|---:|
| A1 | prefix pre-migration | 0.311054 | 4.711830 |
| B1 | indexed post-migration | 0.211666 | 4.576387 |
| B2 | indexed cold | 0.188050 | 0.380268 |
| A2 | prefix after cold | 0.251495 | 0.419075 |

Observed p95 reduction B1 vs A1 ~2.87%, B2 vs A2 ~9.26%; P50 reductions ~31.95% and 25.23%. Warm/cold absolute variation is substantial; one synthetic Android emulator run, not physical or general latency guarantee. Initial migration 491.611 ms, full cold revalidation 470.473 ms. Earlier host SQLite query-only p95 reduction 95.53% is a different workload and must not be presented as the Android measured gain. Actual process termination midway through V3 migration itself remains NOT_RUN on Android (the host SQLite kill/rollback and Android returned-error rollback are separate proofs).

## Corrected combined actual OCR V2 receipt proof

Prior actual combined OCR→native proof recorded in transcript-v2/combined-ocr/CI-EVIDENCE-20261229.md retained stale private receipt in product-runner final metadata log, despite exact native receipt/cold audit. Corrective rerun [52577830904](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52577830904) at exact 4b8d6ebdf3244d38ab611eadbf1df9fb9bd826cc job 162686611215 PASS, artifact 18169575851 ZIP SHA-256 ab92ca2ba210270af15bfabedbfe1f042461d15cd65923d913654edd11dd1484 downloaded and verified. Installed APK SHA b7e281eccfee9e941b1a0111aefe142fbd472771bb1c2656c9401688b19220a6; PIDs 2906→4017→4433. Exact 18 native commits under original actual OCR/classifier pipeline, final cold 18/18 ordinal+document digest+native receipt exact. Final authoritative PERSISTENCE receipt and subsequent cold audit now both e311c1386d9eeda3405432d581bad410c749895f06df1488a71aa33522c5fe99, identical to native commit18. No stale private receipt in product-runner projection; prior observation retained.

General product 64 MiB source/range lease and large logical page streamed seal, actual large ranged extraction, physical Android, production multi-owner/secure transport integration and final G15 gate criteria remain separate.
