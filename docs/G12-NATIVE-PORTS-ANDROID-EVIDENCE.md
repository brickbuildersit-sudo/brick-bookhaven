# G12 native diagnostic port evidence — 2026-12-29

Status: **PARTIAL**. This proves individual actual native ports, not same-application functional parity with the official BookHaven UI. No score changed.

## Exact isolated runtime

- Product inputs: `1aeae42e98c32ba553eb07eb79b9f40631fec55f`. Twelve product Java and five overlay Git blob pins asserted before staging. Source files copied; only synthetic transport, fixture identity/signature and actual gain observation instrumentation applied in the disposable probe.
- Probe APK SHA-256: `23912ee51732cdb92948012d5e21d0f0d4ab3550ebb2ad32518a271635242201` (78,551 bytes); disposable signer certificate SHA-256 `482a8d2b5a5597178c983af840923fdbedbc83f6975660373f99da8952802239`. Package `org.brick.bookhaven.g12portprobe`, only normal ACCESS_NETWORK_STATE, no INTERNET or package installer permission. No protected assets, account, real secrets, personal book or server.
- Android API 35 Play image, user build (ro.debuggable=0), emulator (ro.kernel.qemu=1); isolated installed app, not physical Android. Native runtime, no WebView/game UI. Android operator verified scoped own-tag/PID logs, exact output hash: `0c1cdd3521acbda584f5b1d804b40ae259077fd8c307b7fb92476c369323a222`.
- Music signal fixtures are synthetic four-second monophonic sine waves (440/660 Hz), original Vorbis 22,050 Hz; full hashes recorded in fixtures/SHA256SUMS. Measured post-native MediaPlayer.setVolume gain, not acoustic playback.

## Results actual AVD

| Contract | Observation |
|---|---|
| Room gain, duck, restore, mute, track change, stop/restore | Six applied-gain states observed PASS, native MediaPlayer |
| English TTS | Native installed offline voice start/end and duck/restore PASS; no acoustic listening assertion |
| Spanish LatAm TTS | NOT_RUN (no offline eligible voice); no fallback to Spain/online, no voice installation |
| Link fixture | Initial unlinked, synthetic link → available PASS |
| Invalid release metadata | BAD_METADATA → error PASS |
| Stale release | STALE → current PASS |
| Wrong APK digest | BAD_HASH → mobile caution, downloading, error, no ready PASS |
| Revoked fixture authorization | AUTH_DENIED → unlinked PASS; relink GOOD → available PASS |
| Cancel active download | SLOW mobile caution accepted then Cancel tapped 2550 ms later; actual downloading → available (2.439 s), no ready PASS; timing observations retained |
| Good download | GOOD → checking/available/downloading/ready; update_verified_ready=true; actual archive verification length plus existing SHA/package/version/signer, installed version remains 7001 |
| Actual installer, physical handset, real Worker/TLS/Drive, integrated UI dispatch, acoustic output | NOT_RUN |

The release bytes were an in-memory synthetic same-test-signer metadata-only APK. No update installation was attempted or offered. G19 remains a separate gate. A previous UI tap clipped by the scroll header did not change state; corrected tap was observed, not hidden.

## Independent CI

Initial 52573215549 failed pre-runtime after three public SDK/tool hash assertions, before any FFmpeg command presence/version output. No emulator launch. This remains a recorded failure. CI lane originally introduced at `4c883a5d3280925515deafaee5f7b773163b9eb8`. Exact synthetic OGG bytes pinned and runtime FFmpeg removed at `db203e6a852f29a705f9e12b875f1ce89eff9d91`. Latest run [52573605006](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52573605006) (independent exact-source checkout) completed **FAILURE** overall, with actual API35 Play user emulator runtime established (ro.debuggable=0, qemu=1, boot complete); source pins, build, APK install/signature and KVM passed. CI APK SHA-256 `a419e9e61a48af8f0be129eb219354a500f210613ffe99364168db24431e4583`; disposable signer SHA-256 `654028147b9d55e4285e0f4dfc12559890895d8626c23eaabd8982d64e2eb532`. Evidence artifact 18167091673 ZIP digest from upload step `03b86a100ac44c12f407c6fd94ffc5da0d9a89c900d37e9085d840f1c77aaf77` (short retention).
- **10 updater PASS**: initial unlinked, link, BAD_METADATA, STALE, BAD_HASH metadata available, wrong digest error, auth denied/unlinked, relink, slow cancel, positive verified-ready. Native state sequence and `update_verified_ready=true (installation NOT_RUN)` observed in sanitized own-PID log. No real Worker/TLS.
- **1 music FAIL**: missing expected `music_track_change PASS`; no music markers observed, so distinguish possible automation interaction failure from native playback deficiency (both unproven in this run). Do not infer host acoustic output.
- **2 TTS NOT_RUN**: both languages skipped because airplane=1, Wi-Fi=0, mobile_data=1 instead of fully confirmed radio isolation. This is a safety preflight, not evidence that offline voices failed. Existing local diagnostic English result remains separately scoped.
- Acoustic verification and actual installation NOT_RUN; overall G12 remains PARTIAL. The independent CI does not erase the local AVD music/TTS evidence; the local result does not erase the CI failure. No score uplift.

Next closure is the full candidate app UI flow with same-version local import, nested Drive mock responses, reader/TTS, music settings/ducking, and secure updater state transitions (synthetic authenticated fixtures; no real accounts). Include explicit negative and recovery tests on exact candidate vs official baseline. Unsupported Spanish voice, physical device, and secure product bridge remain separately tracked.
