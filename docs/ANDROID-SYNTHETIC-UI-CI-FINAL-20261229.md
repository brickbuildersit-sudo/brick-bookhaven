# Android synthetic UI CI final verified run, 29 December 2026

Read together with [the complete previous evidence chronology](ANDROID-SYNTHETIC-UI-CI-20261229.md).

**VERIFIED: [run 52522783304](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52522783304), job 162496161525, conclusion SUCCESS.** Tested revision 7d2d3c26b19bfc4e231f2ec4b66eb20c8d03b615. Artifact 18146341711, independently downloaded and ZIP SHA-256 checked: f83151a71ff3c7cc0ac8d674ce2b5bfd00b0de5dbfbccc6b11b3fffa3fb4ae67. Contains nine synthetic screenshots and two JSON reports, no APK, credentials, private book or media. The preceding five failed runs remain documented; no rewriting evidence.

Exact isolated package org.brick.bookhaven.nativegamelab57, APK SHA-256 7b741ddaeed609fd6a5f6bd0b0e7d179ab8387aa6681f6dfc1f3fe12496f9e9e, 4,227,001 bytes, permissions empty, disposable signer; installed base APK bytes verified. Actual Android 15 API35 Google Play x86_64 user build, ro.debuggable=0, WebView 124.0.6367.219, display 786x1704 /320dpi, airplane mode.

| Actual UI and runtime check | Result |
|---|---|
| Stock Settings control, app explicit launch and healthy native marker | PASS |
| Maestro room → library | PASS |
| TXT synthetic fixture → actual native importer → 3 downloaded | PASS |
| Search new → open card → Leer | PASS |
| Warm screenshot OCR confirms paragraphs 1/2 and title new | PASS |
| Warm open real reader controls and save marker, Guardado | PASS |
| Exact package force-stopped, process absent, cold relaunch → 3 downloaded | PASS |
| Cold search/reopen and same screenshot contents | PASS |
| Cold reader commands show persisted Párrafo 1 marker | PASS |
| Warm/cold app-specific CDP forward HTTP000/curl52 | OBSERVED unreachable; no positive control, not a certification |

Native import: 186ms native, 144ms owner posting, 582ms JS settlement. Marker mutation 97ms native, 398ms post, 1379ms JS settlement. No sampled host kernel QEMU OOM/fault matching events; no performance benchmark claim.

Host-only single-thread Tesseract 5.3.4 successfully completed both identical visual oracles with no timeout; no product behavior changed from earlier LAB57. Exact screenshot SHA-256:
- Warm reader: b7c76797d0477c1a10660fc572f2d4060ed4c3a2a4eccd2cdf05f7142b532028
- Warm marker: eb6c0f0701004fcd7a24d37f4cb22e28827eabd21d54ea7619ce96b81729476a
- Cold reader: 0b276a54ac3fedfe8bc72425ac98a5ff6b4929b662fc355c30dc6a148eeb5cd8
- Cold marker: 0f1e693346c9ee099ef055f93a1b987682c1f7ce9fbc4b75834ce6b944e041bf

**Limits:** this is a proven independent CI lane for synthetic actual native import/reader/storage/UI, not a release authorization or physical device result. API26, real Drive and local speech/audio, full TalkBack, CDP positive control, production-signing pipeline, comparative performance, and other gate requirements remain unverified in this run. No score update, no merge or production change. Canonical main R50.5 remains 4d84849711d51963e719a6e50d749e483e4dec2f. Quota: free public standard Ubuntu runner, no paid resources employed. No further blind reruns.
