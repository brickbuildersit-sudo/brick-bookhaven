# G05/G15 — native storage Android experiment and clean app regression
Status: PARTIAL. No score change (60/100), no release, no migration of existing user data.
Authorization scope: isolated Android 15 / SDK35 AVD BookHavenLab35, explicit qemu=1 on private ADB server 5039 serial emulator-5580. No physical device, no production endpoint or signing key. The previous failed .lab profile was retained, never wiped. Distinct packages and synthetic files only.

## Actual app entry-point verification
A separate signed lab package org.brick.bookhaven.labfresh (5087, source 04f631ab, SHA256 887af7423eea3ed6f08efeed67044510fc1bf28abc1892cfc9a56a2edd24479) started with exactly one demo book. This was NOT built from later remote-session privacy commit. Used OS document picker Downloads, four selected files (original synthetic PDF/TXT/CBR/EPUB) and observed progressive arrival 3→4→5 downloaded including the demo. PDF original page 1/2 correct, horizontal swipe rendered distinct page 2/2. Prepare icon gray→green, second tap displayed exact page 2/2 original transcript with all five text segments. EPUB title/chapter/body and TXT original text rendered via actual reader. CBR three original images, swipe showed distinct page 2/3. No acoustic TTS or OCR proved. Repeated UIAutomator null-root errors were test-observation failures; corroborated correct screenshots / subsequent tree, not classified as functional passes automatically.
After force-stop only .labfresh, launch COLD TotalTime 3341ms, shelf still five and continued TXT displayed; reopen from shelf PDF restored exact page 2/2 and green prepared audio. No ANR occurred since boot in dumpsys; one earlier meminfo sample while opening 100310 KiB total PSS, 310204 KiB RSS (not peak/p95). Open took longer than first 12s capture in that sample; later capture rendered. This is a positive clean-profile sanity, not root cause/resolution of earlier IDB loss, not same-device rollback or complete parity. CBZ, large real reader, negative imports, settings, real Drive, actual installer and physical device NOT_RUN in this pass.

## Native Android stress lab (not app integration)
Role: storage engineer + adversarial QA. Toolchain: existing isolated SDK35, JDK17, javac/d8/aapt2, actual Android SQLite and fsync through AndroidCatalog; explicit private ADB; source fixture replay and logcat marker + process-death validation. Exact imported original reference harness patch sha256 989d1a9bd64a1287e8219224f3cec14dc38916340a8f05aea782bcba2fe3061b. Independently built signed lab APK .durablelab SHA256 7fdf014039e8845fe7dfea418a9fac9fbc98f51ccb4c2fdb6598e9e47c36101e installed first. First phase failed before reserve, actual java.lang.SecurityException: getFileStore via Android java.nio Files.getFileStore(media). Desktop Linux passes did not cover platform restrictions. Kept failed package and logs.
Correction: injected SpaceProbe contract; default desktop Files.getFileStore, Android StatFs verified usable blocks times block size (checked multiplication, invalid values and exceptions fail closed). No permission increase, algorithm and publication ordering unchanged. Added desktop tests for zero, negative, and exception capacity before opening source or reserving metadata; compiled locally, Linux execution CI. Rebuilt distinct lab-only .durablelab2 identity via two local string substitutions in manifest/Activity allowlist, version1, disposable signer, APK SHA256 911ca56439ae0189213581e7ee5247acc09d6760b3fce4e33838438902568eeb; verification v2/v3, no requested permissions. Source default remains independent .durablelab. No APK/cert published.

Second run qa20261226b:
| Kill point | Own PID gone | Recovery visible | Entries / pending | Second recovery |
|---|---|---|---|---|
| reserved | yes | false | 0 / 1 | quarantined-incomplete |
| chunk | yes | false | 0 / 1 | quarantined-incomplete |
| staged | yes | true | 1 / 0 | no pending |
| rename-before-directory-sync | yes | true | 1 / 0 | no pending |
| renamed | yes | true | 1 / 0 | no pending |
| committed | yes | true | 1 / 0 | no pending |
| sql-transaction | yes | true | 1 / 0 | no pending |

Each recovered row verified exact hash/length/ID/page and unique ref, two recovery calls. SQL failpoint is real intermediate Android SQLite transaction rolled back after process kill (test-only adapter before production-like complete, not instrumentation within complete). Real selfcheck PASS: shared-loss detected, read-only confirmed, wrong hash rejected, UUID/page preserved, alias separate, cancellation durable, reopened verified. One actual 125829120-byte synthetic stream, 65536-byte buffer, elapsed 2036ms, Android PSS before 15398 KiB, after 16715 KiB, max heap 201326592 bytes. This is not peak, p95, original-format streaming or battery.
Retained evidence text SHA256 56f3b2350f0da31ee246950245a71a55f728b7fc5bdf7226106d000790da5c2a; raw local logs and screenshots retained in lab, not pushed to public repository. Selected screenshot SHA256:
- PDF1 835d7e4bce7ac0c37b547671a90d67ae71caa11048435fb1343d0152c0637f6d
- PDF2 d27a93d869f10be6f707b80f83a1ff44091a0ec7ea97947266d63a47b37aacdc
- transcript2 9574f6a6a2ae978ee5e47ce70d43b7cb82e53326732929c3b45233fd084b59f5
- EPUB 2914463b9cac226999565c2439477bd7690eee4172e97f11777857e317bda984
- CBR1 558d663f93e55c3f4e703dcc007fbfdabc2cc6b41b1802e9d3f130d6130694cc
- CBR2 7916e43b871066276b98fdf5be8fc76c052580d7e3dc19a4561236e65d02adbf
- TXT 3a0c51a15f53e7e8a691fa73346744c4ad478786a4c8b9c9ccb36f1bc60d7433
- PDF after restart c4d85819167307c4a70cd42fd47f81a693abc6bbcd59929c43fb09aec91e3b1a

## Next gate, not auto-approved
Must connect migration only in isolated synthetic lab, preserve legacy metadata and UUID/progress/cover/narration, immutable media generation exact hash and bounded stream, journal/recovery and no deletion/GC before equivalence, rollback legacy read prior authority tested. Failclosed missing media and verified reimport (not speculative reconstruction). No production data migration. G05 PARTIAL: multi-instance WebView/native coordinated writes, actual app integration, API26/35, true quota, reboot/power-loss, all media types/rollback still not proved. G15 PARTIAL: actual large document reader and archive streaming/decoded memory, OCR performance not measured. 12/13/14/19 remain partial/not run; G17/18 separate. No score awarded for a standalone lab.

## Follow-up CBZ and exploratory screen timing
Same clean 5087 lab package: imported original CBZ 3487 bytes via actual SAF, shelf grew to six downloaded. Existing CBR 9027 bytes and CBZ shared display name 'bookhaven-qa' but were separate slots; newly imported CBZ opened page 1/3, first CBR reopened page 2/3 after previous process restart and same-name CBZ import. Exact distinct file formats, same illustrative test images; progress independent in this scenario. No ANR since AVD boot.
Exploratory CBR 10 warm swipes 350ms alternating page 2↔1, screenshot polling compared three flat synthetic RGB points (70,80,140 blue vs 140,80,140 purple). Two successive matching full-screen captures required; all 10 passed. Host first-match elapsed ms 5632,4734,6174,5150,4653,5176,5053,4568,5019,4998; nearest rank p95=6174ms. Two-confirm ms 6634,5711,7438,6236,5759,6231,6191,5676,6145,5997; p95=7438ms. Host overhead includes ADB, 350ms input, screenshot/pull, polling and concurrent local browser work; NOT renderer latency, NOT controlled benchmark or baseline comparison. Snapshot PSS 93030KiB, RSS294944KiB, swap PSS12296. No ANR since boot. Raw timings local only.
G14 next: 20+ predeclared samples per workload, exact baseline/main and candidate in separate package clean QEMU profile with identical resources, no concurrent browser work, same fixtures and initial state, measure in-process action timestamp through committed page raster + frame/cursor displayed via lab-only instrumentation (not production hooks), p50/p95 + PSS time series, Perfetto/gfxinfo; actual physical battery/ANR/device matrix separate. No score awarded.
