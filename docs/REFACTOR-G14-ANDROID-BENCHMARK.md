# G14 comparative reader benchmark (API 35 laboratory)

Status: PARTIAL. No quality score change. No production or physical handset used.

Exact sources: main `4d84849711d51963e719a6e50d749e483e4dec2f`; candidate `9bdfccffd1ecf4e92549bbeab095dd031d0416ee`. Both local diagnostic builds used identical authorized reference assets and separate lab-only package identities; permissions INTERNET and REQUEST_INSTALL_PACKAGES removed; temporary debug hooks never included in product. Android 15 API35, WebView 124.0.6367.219, 786x1704 physical / 393x780 CSS, 2 cores, 2GiB, SwiftShader. Private loopback CDP only, forwarded ports removed and diagnostic processes stopped.

Synthetic inputs: PDF 1,523 B SHA256 `63ae080b756c76ccba6dc8da4d76e02ef3f454e17cdfcab0b383e1a17919425f`; CBR 9,027 B SHA256 `33a352797c60e69ecf479dcb6ffd83b590a83c32e392c67ca3c0a853b6c7d29c`.

160/160 observations via actual reader controls. Each arm and format: 20 page transitions 1↔2, 20 warm close/reopen. performance.now() captures click and two consecutive requestAnimationFrame matches for requested page index/status, completed real raster image or non-empty canvas, not rendering; excludes PDF curl buffers/anchors. This is in-process render readiness, not precise compositor presentation. Sequential on same device, no competing intentional load. p95 uses nearest-rank 19/20. Units ms.

| Operation | Main p50 / p95 | Candidate p50 / p95 | p95 delta |
|---|---:|---:|---:|
| CBR page | 796.3 / 939.0 | 813.5 / 957.7 | +2.0% |
| CBR warm open | 1446.0 / 2027.8 | 1223.5 / 1887.3 | -6.9% |
| PDF page | 3240.3 / 3488.1 | 3022.4 / 3627.3 | +4.0% |
| PDF warm open | 2899.0 / 3242.4 | 2947.2 / 3426.1 | +5.7% |

First observed open (single, not cold distribution): CBR main 1521.5 candidate 2326.5; PDF main 5220 candidate 5225. Android Activity launch TotalTime main 1211 candidate 1035 (single sample). No ANR observed since boot. Raw synthetic sample hashes (retained local): CBR main `1538c937b75d85201f7dcb20b00a57db69d344f8da3d74138c00d0bcb0363360`; PDF main `09e360c957f6219ecc68fe9ab2933dc99a81427daf960dd6ea57f838cd61a82b`; CBR candidate `8bc145e0d77293c2ccbd72ebdc2491dab7c9051f51ce795ca9927ed6f927447d`; PDF candidate `17ccfa0343d1f4a5e89738fc5d098a2699b11b4a5144d92f38651f861d9cac19`.

## Memory: confounded, not a certification

App process CBR post-run PSS main 86991 KiB candidate 110594 KiB; ashmem 16583→37869 KiB; native heap 15497→15629; private dirty 37376→39548. PDF post-run main 88579 candidate 112459; ashmem 16723→38083. A paired cold-room check (force-stop, launch and 10s settle, ABBA order): main 75071 KiB / ashmem8375, candidate 94644/24663, candidate 94150/24673, main 91596/24627. Main itself gained ~16 MiB shared graphics over chronology; candidate residual vs last main ~2.6–3 MiB. No provable unique reader leak; renderer attribution, combined PSS time series and peak unverified. Retail pack registry empty, no alternate pack staged. Independent Linux Chromium reader two fresh processes per arm, 16 opens each, six 1200x1800 synthetic CBR pages: combined PSS median main 348005 vs candidate 346882 KiB (-0.32%); final close+GC 450111→452560 (+0.54%); both 32 URLs created and revoked, zero live URLs, 8 DOM nodes; no errors. Not Android evidence.

Learning: initial test selected text instead of paper gesture; real range selection is intentional. Separate desktop mouse range and touch CDP swipe, assert both negative and actual navigation; Linux and Windows harness corrected without runtime changes. The initial ADB elapsed time included screenshots and is excluded from benchmark. The Android PSS delta is not waived or blamed on the emulator; shared graphics chronology needs controlled attribution.

Still NOT_RUN: repeated cold reader distribution, larger documents/comics and long-session profiling, physical battery/thermal/device variability. G14 remains PARTIAL pending those tests and explanation of unresolved PSS; no production promotion.
