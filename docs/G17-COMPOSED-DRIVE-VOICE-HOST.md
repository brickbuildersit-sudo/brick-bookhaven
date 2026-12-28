# G17 actual native host composition: Drive fixture + SAF + local foreground voice

Base 8ac8d2b44b4cdc01e02f58bb8d4e94c33e0a6ff9, exact source/synthetic CI both successful (52340535573, 52340535563). Canonical 70/100 unchanged, G17 PARTIAL. No main, official APK, production, user credentials, real Drive, or network endpoint.

## Observed and corrected

The previously verified mixed native lab could not stage against HEAD: its exact source patch expected the old Fixture fields and open/range/revoke bodies before native large-range and CBR work. The RAR worker pin also referred to the older pre-admission-guard blob. Rebased the synthetic only overlay on current exact anchors, retaining selected-source fingerprint/lease fields and CBR/large range routing; pin now exact guarded worker blob adf1f2ed0ba7a423ffc4a358e3f5887aac64e407, same installed RAR WASM. No permissive patch or engine replacement.

The CBZ geometric fixture generated on Linux initially had the same 114490-byte length but different SHA b91a5df7… from earlier Windows exact SHA 1f150aaa…. Python 3.12/zlib1.4 and Python3.13/zlib1.3.1 produced the same Linux hash. Setting ZipInfo.create_system=0 (original Windows ZIP platform field) reproduces exact prior SHA 1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1. No fixture pixel or encoding change. Existing fixture generator now pins platform metadata. EPUB b4c26049…, RAR4 ea39ef56…, RAR5 e27b8689… also exact.

## Composed architecture

- One SecureNativeChannel and one GameStorageOwner: SAF and NativeDriveFixture route through the same library authority and lease system; actual OriginalDriveClient stage denies any socket network path. Drive fixture provider owns generation/token/catalog admission, exact source hash, source claim/recovery and native revocation.
- Foreground speech shares the same authenticated WebMessage channel; independent of serial storage queue, bounded by its own lane. Typed callback; no native legacy registration, eval, direct native file access in WebView or second DB.
- One immutable BookhavenAndroid JS compatibility facade assembled from two disjoint ports, no overwrite of existing facade and no installation after pagehide. Storage/Drive commands use serial wrapper around same authenticated wire; voice uses underlying secure typed wire. No fallback globals, no duplicate reading DB. Existing isolated standalone facades continue to work. Retired Drive callbacks/operations denied, stale events dropped.
- Dedicated package nativegamelab36 (not installed). Permissions-free synthetic host, system TTS discovery only. No link/install/update/ambient media capabilities exposed. Synthetic network state does not attest physical connectivity.

## Executed checks

- Real source staging of mixed six historical synthetic books + actual SAF PDF and synthetic Drive TXT path and foreground speech. Exact inputs and parser pin enforced. No runtime storage migration performed in this cut.
- SDK35, ECJ3.40, exact AndroidX lock compile: 0 errors, 57 warnings. Owned classpool verifier: 162 classes; legacy symbols ABSENT; secure channel PRESENT. No Android runtime claim.
- Node composed 2/2: authenticated wire, pending storage then voice, exact Drive commands/catalog/ready, stale/replayed voice callback, lifecycle close and legacy facade denial; pagehide during initialization. Prior standalone voice and Drive facade tests 5/5. Transport mock explicitly labeled.
- JVM actual staged NativeDriveFixture + OriginalDriveClient (org.json 20240303 JAR exact SHA3cf6cd6892e32e2b4c1c39e0f52f5248a2f5b37646fdfbb79a66b46b618414ed): nested catalog, no transfer before catalog, malformed Content-Range, exact stream bytes/claim, wrong main-frame/URL/revision, duplicate token/claim, revoke after partial consumption and disconnected catalog. Temp fixture files cleaned. Real native parser/transport logic on JVM, not Android WebView or account.
- No AVD, device, APK install, actual game screen or voice output in this cut. Next run exact staged profile on authorized private Android AVD (if available) and test actual migration/SAF/Drive/narrator/stop with repeated cold read; API26/35, true WebView caller frame/origin DAST, media/update, pressure/latency and physical battery remain pending. No gate complete.

## Reproduction
Generate exact synthetic fixtures with android-build/lab/g17-real-adapter/fixture-cbz.py, reflow-epub-fixture.mjs, labs/rar-only-wasm/game-fixtures.py; use verified public vendor. Set BOOKHAVEN_NATIVE_FOREGROUND_SPEECH=1 BOOKHAVEN_NATIVE_LEGACY_DERIVED=1 BOOKHAVEN_NATIVE_SAF=1 BOOKHAVEN_NATIVE_DRIVE=1 BOOKHAVEN_NATIVE_COMBINED=1 and exact BOOKHAVEN_LEGACY_CBZ, BOOKHAVEN_LEGACY_EPUB_FILE, BOOKHAVEN_LEGACY_CBR; stage via stage-android.mjs as previous foreground report. Compile staged sources and run verifier. Run Node tests composed-native-facade, native-drive-facade, foreground-game-speech. Compile NativeDriveFixtureTest.java against staged compiled classes and exact desktop JSON JAR, run its main; no Android runtime classes invoked in test.
