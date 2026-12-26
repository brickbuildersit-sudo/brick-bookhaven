# P1c-c Android native boundary and isolated lab

## Source changes
Base candidate ae8fbf99f8eed3fb37982d86bd039ebe0223371d; main 4d84849711d51963e719a6e50d749e483e4dec2f unchanged. OfflineRequestRouter owns bundled assets, HTTP method/origin/path rules, ranges, and bounded Drive token responses; MainActivity delegates to it with an AssetManager and generation/lifecycle suppliers, no Activity/WebView inside router. PreviewRange owns budget. Existing bridge names, manifest, store, signing contract and endpoints unchanged. MainActivity loses 135 lines; native host still owns remaining lifecycle/TTS/Drive/export. Range budget tests and portable vendor symlink escape fixture added; Windows junction points at a synthetic external file, Linux directory symlink tests same realpath boundary, no OS file read.

## Environment verified
Legion private local lab, Windows, official Android Emulator API35 AOSP x86_64, WHPX acceleration confirmed by emulator -accel-check (0). Boot ~57.9s. Private ADB server 5039, explicit emulator-5580, ro.kernel.qemu=1, ro.build.version.sdk=35. Guest Wi-Fi and data disabled. Guest viewport 786x1704, density 320. No physical phone, no real account, no official package installed; lab package org.brick.bookhaven.lab with disposable test signing key, never publish key/APK. Source trees and reference assets stay separate.

Pinned official archive hashes (SHA1 from Android repository metadata, SHA256 from Adoptium):
- emulator-windows_x64-17302827.zip 8387a3414862a471f512255f4370c9263b76e984
- platform-tools_r37.0.4-win.zip 1f41bf0a29e264e62226a9800c7e5b7c0f2b39e8
- x86_64-35_r02.zip 2d857d170c0d1b827149565da34b3383e5306f7f
- platform-35-ext15_r01.zip ce757091f933b7ac646bf197ce8957cc73b95614
- build-tools_r35_windows.zip af059bb67cf7786f45ee0db85e2d24985df1b4b6
- Adoptium OpenJDK17U-jdk_x64_windows_hotspot_17.0.21.1_2.zip: SHA256 eafba0944f777abdc74d5aad16049c9b5a1275b6ce99e2939ba9f7f3e6f08c87
- authorized reference APK 126000425 bytes SHA256 24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a, 581 assets extracted only; no PDF/EPUB/CBZ/CBR or credentials.
Emulator invocation: -avd BookHavenLab35 -port 5580 -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader_indirect -memory 2048 -cores 2; private AVD/env. SDK and source revisions pinned. Build helper and synthetic harness in android-build/lab/windows.

## Results on real Android OS in emulator, not physical phone
| Scenario | Result |
|---|---|
| Build main/candidate SDK35 javac/D8/aapt2/zipalign/apksigner, test identity, v2/v3 verified | PASS |
| Signed lab main 5050 -> candidate 5051 via PackageManager install -r | PASS, version confirmed |
| Native SQLite synthetic page2/block4 + localStorage local-persisted before/after update | PASS on visible UI |
| Different disposable signer update | PASS rejection INSTALL_FAILED_UPDATE_INCOMPATIBLE, 5051 retained, data intact by UI |
| Real full main app room/menus with authorized assets | PASS |
| Main library/lunar door/SAF local TXT selection/file import | PASS, 2 books, QA file in shelf |
| Open original synthetic TXT and save marker | PASS, exact text and marker in UI |
| Full main 5052 -> candidate (router split) 5054, same disposable signer | PASS, version confirmed |
| Candidate room/library and same imported book opens, old marker visible | PASS, migration retained on real native WebView |
| Selected book screenshots cropped excluding system bars, 1226160 px | 6645 pixels differ, zero delta RGB >10, maximum delta 6, mean max-channel delta 0.007535, geometry controls same |
| Node app/Worker test | PASS 228/228 after portable junction fixture; prior Windows symlink privilege error corrected, not ignored |
| JVM WebAssetPolicy, denied UpdateBridge, denied NativeReadingBridge, PreviewRange budgets | PASS all 4 |
| Main/candidate early launch TotalTime | 914 ms / 1163 ms warm; not full readiness timing or benchmark |
| Main/candidate early process PSS | 105887 / 104315 KB; one observation each; not p95, whole-process WebView RSS, battery, Perfetto or physical-device performance |
| Full app Drive, real TTS, official Worker/actual updater install session | NOT_RUN; intentionally offline and no credentials |
| Unambiguous migration of this TXT entry | PASS as observed; not all formats/ambiguous migration or kill/quota/concurrent stores |
| Router actual private-range response and token expiry/live Drive | NOT_RUN; no real transport. Bundled asset path proven through full UI; negative policy/budget covered JVM |

No full security claim from test counts. Evidence locally includes UIAutomator snapshots, screenshots, install output, meminfo, and test logs; private media and APKs deliberately not uploaded. A fresh source CI run is required for this commit. Gate 09 stays PARTIAL (large remaining native host and bridge), 11 PARTIAL until full reproduction review, 12/13 PARTIAL (subset on emulator, not all flows/devices), 14 PARTIAL (point observations only), 19 PARTIAL (OS replacement and signature rejection, not actual release updater/install rollback). Strict score remains 20/100; no production changes or multiuser.
