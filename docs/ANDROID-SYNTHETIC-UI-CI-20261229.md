# Android UI CI laboratory: 2026-12-29

**Scope:** synthetic isolated BookHaven, Android emulator and Maestro. No official APK, no personal books/media, no user accounts, no production or score mutation. Standard public-repository GitHub Ubuntu runner, KVM; Maestro CLI 2.14.0 pinned archive SHA-256. All APKs signed using disposable lab signing, never published. Only synthetic screenshots and machine-readable reports uploaded for three days.

## Evidence chronology

| Revision | Workflow run | Result / observation |
|---|---|---|
| cd131833a5efed35a25006f1b168daffc00a68d9 | [52516463439](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52516463439) | Actual API35 Play user device and signed lab install; device disappeared during Maestro startup (FAIL). |
| 5b032d99af54e782972b7821e1cbb74c1b5b35df | [52517356440](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52517356440) | Build PASS; KVM access failed before emulator (FAIL). |
| f1509281e591e894922c27c4d5827af30170a595 | [52517596733](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52517596733) | Alternate renderer and KVM settle; stock and direct startup pass, real Maestro room/library and TXT selection pass; import then displayed 0 new, 1 error/BRIDGE_TIMEOUT. |
| f60e20c7cbfd5a8ef314ca9656c51fded93763b4 | [52519213808](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52519213808) | LAB57 strict opaque-panel raster guard, actual import shows 3 downloaded, cold preserves 3 without reimport. Actual screenshots show paragraphs 1/2 in both warm and cold reader, but accessibility matcher timed out on hidden chrome. Marker NOT_RUN. |
| 406a16bd487ee27daf449f6cded2e1b44938dffc | [52521455747](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52521455747) | Source and vendor build CI pass. Actual same strict guard, workflow FAIL following host OCR warm timeout; cold recovery, reader visual oracle pass. Marker NOT_RUN. |

## Final run (52521455747)

Job 162491659173, artifact 18144763314 (ZIP SHA-256 f4bdffd3a80b64b64cb159430e820bbe9f40647a24459626c3f677befc427975). Exact APK SHA-256 e8c7cce4d2bc04a05c6c3e462438a9b9ed32a2c9732bbdf5b237e9522c0f5b3d, 4,227,001 bytes, package org.brick.bookhaven.nativegamelab57, empty permissions, disposable certificate. Installed base APK hash verified. Actual Google Play Android 15 API35 user/0, emulator, WebView Google 124.0.6367.219. Display 786x1704 /320dpi. Stock control and direct app healthy marker pass. App airplane mode and Wi-Fi/data disabled.

Maestro taps actual room and library actions, selects TXT synthetic fixture, confirms transfer and 3 downloaded books, searches new, opens its card, taps Leer. Runtime import PASS, native 172ms, UI owner posting 117ms, JS settlement 394ms. Native instrumentation outputs scoped operation/latency only; guard suspends draw only while library fully opaque and resumes at transitions, preserving animations and state.

Warm host Tesseract 5.3.4 hit 10s subprocess timeout; the CI job remains FAIL, not converted into PASS retroactively. Cold recovery force-stop/relaunch independently passed without reimport, confirms 3 downloaded and visible reader title and two paragraphs. Cold actual CI OCR matched fixture. Both archived screenshots then independently validated with host Tesseract single-thread (`OMP_THREAD_LIMIT=1`), matching Párrafo 1, Párrafo 2 and new 0% in ~1s total, image hashes:

- Warm: 7d113d390aa88b55111b5526fa9e515e385829ec29cf77335b5409b36eb16a77
- Cold: c8377d214acb5f46a05d5a39b17afe217b5fcacadac8cc471527cfc74470bdfb

CDP observation unreachable warm/cold, curl 52 HTTP 000, no positive control; not complete G17. Host kernel OOM/fault matching counts zero. Marker warm/cold NOT_RUN. Hidden-text accessibility mismatch is known and not accessibility acceptance. Warm OCR failure is separate from product function demonstrated in pixels. Next harness improvement, if approved: constrain host OCR to one thread and handle inner timeout within existing overall 60 seconds (no product timeout inflation), then execute marker persistence test. Keep every prior negative in evidence.

No API26, real Voice/Drive, TalkBack, physical device, memory/performance ABBA, production-signature or security gates certified. No official score update; main verified 4d84849711d51963e719a6e50d749e483e4dec2f unchanged.
