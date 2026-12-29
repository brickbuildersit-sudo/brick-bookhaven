# G15 transcript v2 native adapter: actual Android evidence, 29 December 2026

Scope: isolated synthetic package `org.brick.bookhaven.transcriptv2lab`, permissionless release-like signing, API35 Play x86_64 user-build emulator, no personal data, no main/production/APK distribution. This demonstrates the compact native adapter, not actual integrated OCR or completion of G15.

## Preserved negative baseline

Source f6e2e8ffa92668e5629762eeff1ce7deb377cc12, [CI run 52572765513](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52572765513), job 162668902224 FAILED after source/build/VM boot. Exact installed APK SHA-256 bc5db57ecce0616646e5f35b15d8391732006a72c8be11d62620e1d2502dd65e. Actual artifact 18167580903 (ZIP SHA-256 0ec2b5b9cca504a465edf2c5370c9c8ef5ea3a8ee3baf277fc8c857116b93012) records explicit `TRANSCRIPT_V2_FAIL IOException`, `fstat failed: EBADF` after the renderer detached its transferred descriptor. The failure is not reclassified as PASS.

## Correction and actual retest

Only `NativePdfProof.java` changed at a9a5652403cb49fa528d08992eb0832e28f2d042: keep our proven read-only observer descriptor, transfer its duplicate to PdfRenderer, check original observer after independent count, never reopen by path. Source and APK build passed again; JVM 1,251 pure checks and SQLite 41 host checks passed.

[CI run 52574355515](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52574355515), job 162674463393 completed SUCCESS. Exact installed APK SHA-256 3960239b1f1cdacc9aa5c89272aadf03a319a068ff47309cfe986cf34215a714. Actual runtime artifact 18166213971 (ZIP SHA-256 4ad92e132577b07998a63ca2c2e5b7f1110b4140cf315237d5881953f5be3927), downloaded and hash verified. Evidence is generated JSON only.

- API35 user-build, synthetic emulator, package exact, installed APK bytes and signer preflight.
- PID 2518 phase1: validated actual renderer 4/2-page counts and size/hash negatives; exact native commit of page1; visible `TRANSCRIPT_V2_PHASE1 9 checks`.
- Force-stop confirmed PID gone, relaunched PID 2856; visible `TRANSCRIPT_V2_PASS 19 checks`.
- Cold exact page1 and duplicate receipt; native/OCR/empty typed synthetic counters; exact historic page and final receipt; bounded indices.
- Actual Android StrictJson/JSONObject parse and transactional legacy migration; idempotent replay; malformed second legacy row caused rollback of new header/first page; v1 rows retained byte-exact in both valid and invalid paths.

Actual OCR inference, 18-page real-engine-to-native combined path, 1,200-page mobile performance, extended chunk staging parser, production authority/secure bridge integration, physical devices and G15 gate closure are NOT_RUN by this run. Separate lab tracks retain their own scopes and evidence.
