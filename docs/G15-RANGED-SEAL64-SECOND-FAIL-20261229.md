# G15 actual ranged seal integration — second failure and transport localization

Exact source `66d1676f8186d8a8e24bb070e0d4cbba6c30e5e1`; [CI run 52586236669](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52586236669). Attempt 1 (job 162715746286): pinned public input fetch HTTP 429 ×3, exit 22 before build or Android; no artifact. Concurrent standard vendor job 162715746369 used same fetch script successfully and passed. One authorized retry after >10 minutes cooldown, same commit; attempt 2 job162722594856 compiled/installed exact lab and proved actual source/range bootstrap, but failed preparation. No additional rerun. Artifact 18172309501 ZIP SHA256 `d5242dcb25cf66a06352e5f46179b8703535c3eceee22aa6fc33ed6eaef1cb15`; installed APK SHA256 `87a8bffb989578630477bacf07a9a8e366790220050902757566fa48e98f85d5`; PID2493, API35 user build, airplane. Scope synthetic only.

| Actual marker | Result |
|---|---|
| Native source hash `da73e7423568f345c07a5b8e785a0128076267cf926b5ab5ee36db909e2d8736`, four physical pages, 67108864 bytes | PASS |
| Seven invalid operations: 3 native 404, 1 browser fetch rejection, 3 local; zero native read bytes/requests | PASS |
| Valid 32768-byte header, native offset0 and exact transferred size, exact PDF header | PASS |
| READY and visible UI tap, fresh checkpoint cursor0 | PASS |
| First PDF.js source request offset0,262144B | PASS (actual native transfer) |
| Second PDF.js source request offset66846720,262144B | FAIL: zero observed read bytes |
| Pause, classified source page, ordered annotations, native commit/read, resumed and final cold | NOT_RUN/FAIL: missing PAUSED after 240s |

Exact own-app failure screenshot shows the preparation action still running, with stop enabled and checkpoint0; no transcript completion. Primary Chromium source indicates the Android intercepted-stream loader interprets standard HTTP Range and seeks the returned stream itself: [loader](https://chromium.googlesource.com/chromium/src/+/4c509b812ed32980debbc54195ad5bb07f9ff670/android_webview/browser/network_service/android_stream_reader_url_loader.cc), [seek implementation history](https://chromium.googlesource.com/chromium/src/+/2ab7c1917b..8f1ff9dfca). The already-offset bounded native stream is therefore at risk of a second seek. This is a strong causal hypothesis, not a verified trace of the exact installed WebView version. Host Chromium with intercepted synthetic requests reproduced intended negative/positive control flow, not Android WebView seeking. A local transport change must prove exact nonzero-range content/length, strict denial and bounded native accounting before claiming progress. No wider source cap, timeout, personal data, production or score change.
