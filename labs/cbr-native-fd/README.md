# G15 CBR streamed FD spool — experimental Linux proof only

Base e1cc38c13e274a22a8d4acd9edcacc174d501375. This does not change the app or its CBR runtime.
The input is a caller-owned regular-file descriptor; it is never loaded into a JS Blob, and archive paths are never used as extraction paths.
Only RAR/RAR5 and no external filter are enabled. Every regular entry is drained, including non-page solid predecessors. The parser writes opaque ordinal files under an already-open private stage directory. The separate harness checks exact source SHA-256 before/after, output hashes, decoded dimensions and fixture pixels, then fsyncs the manifest and atomically publishes the stage. Failure and SIGKILL leave the stage unpublished. This is a lab wrapper, not a native database transaction.

## Reproduce offline

Obtain the exact public libarchive 3.8.12 tarball from https://github.com/libarchive/libarchive/releases/tag/v3.8.12 and check SHA-256 `6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454`. Existing public fixture generators cite upstream test data; generated comics are original synthetic PNGs. No copyrighted comic content, user data, APK or binaries are stored here. Retain upstream COPYING and all required linked notices for any distributed derivative; the independent G18 notice closure is incomplete.

Linux x86_64, GCC 14.2, Python with Pillow 13.0.0. Use fresh directories, do not point at an existing library:
```sh
bash labs/cbr-native-fd/build.sh /path/libarchive-3.8.12.tar.gz /tmp/bh-g15-native-build
python labs/rar-only-wasm/fixtures.py /path/libarchive-3.8.12.tar.gz /tmp/bh-g15-public.json
python labs/rar-only-wasm/game-fixtures.py /tmp/bh-g15-game
python labs/cbr-native-fd/verify_spool.py /tmp/bh-g15-native-build/cbr-spool /tmp/bh-g15-public.json /tmp/bh-g15-game /tmp/bh-g15-native-report
```

Observed exact run: 13 positive, 15 denied, one actual process SIGKILL after first page stage created and exact retry succeeds. Both 110-page originals (~77.1 MB) decoded and compared; parser child peak RSS 14,388 KiB sampled via wait resource accounting (not entire host/browser memory). Parent performs one image decode at a time. The build linked static libarchive and only libc dynamically in this fixture. Archived RAR5 solid predecessor checksum corruption rejected even when predecessor not a page. RAR4 synthetic solid flag rejected; upstream RAR4 parser explicitly reports solid archive support unavailable. The original two upstream RAR4 archive samples in this test contain linked entries and were rejected by policy; ordinary synthetic RAR4 stored comics pass. No assertion of support for every RAR4 compression method.

See evidence.json for compact exact observations. The durations are parser child only, not UI-open latency.

## Android next gate

Use out-of-process nonexported worker with no ambient permissions, bounded Binder FD handoff and regular private committed source. No arbitrary URI or archive path extraction. The source proof must bind raw SHA, size, generation, owner/incarnation and operation. Commit verified page sidecar+index under existing native authority/receipt with exact crash recovery; hash per page and verify decoded dimensions, order, key and bounds. A reader requests only its current authorized page(s), max three decoded pages. No reuse of a stale or revoked lease, and no publication before final predecessor/CRC check. Retain source and journal on kill; reconcile only exact intent. Explicitly reject unsupported RAR4 solid with understandable UI, do not silently display a subset. Test cancellation and resource limits: RAR5 dictionary can be 64 MiB plus temporary resize, RAR4 PPMd may reach 256 MiB. This sample does not prove memory safety for all compressed files.

NDK/ABI build, Android isolated service, hostile native parser/advisory closure, real app reader integration, PSS/end-to-end latency, large compressed/solid comics, Android operation replay and full license attribution NOT_RUN. No G15/G18 score or production change.

### Android compile-only result (28 December 2026)

Official current LTS Android NDK r30, revision 30.0.16248370, clang21.0.0; download source https://developer.android.com/ndk/downloads and exact ZIP https://dl.google.com/android/repository/android-ndk-r30-linux.zip, 738633529 bytes, official SHA1 5107f898313790e449e87eee2183d9a20602dee9 and measured SHA256 753611f410d002cfcd3f3dc2ef49aad532089d3180b436c060a90bf0fcb64df2. Temporary Cloud workspace only. Initial build failed with missing android_lf.h; second build used exact upstream contrib/android/include (not a compatibility shim). Strict compile and link succeeded in both API26 minimum x86_64 and aarch64. Observed ELF dynamic NEEDED libdl.so and libc.so only, PIE+NOW. SHA-256 x86_64 5136c2f6228fde442f6772ce02e00370518de3a359328ea40d70e304934668e2; aarch64 674dbd346da21959294858f57a269e1f6220667b344e8481c319619273f58446. Paths/link maps may affect repeatability, no claim reproducible binaries until independent clean builds. Standalone ELF proof is not APK/JNI/service/runtime proof. Source-only repeat command: `bash labs/cbr-native-fd/build-android.sh LIBARCHIVE_TAR PINNED_NDK_ZIP FRESH_OUT`. No executable staged to Git.

### Isolated Android worker actual API35 lab (28 December 2026)

Separate standalone synthetic APK `org.brick.bookhaven.cbrfdlab`, min26/target35, no declared permissions, nonexported isolated service. Two FDs cross Binder (regular read-only source and output pipe); no pathname or large array. Same C parser in both Linux file-spool and Android stream modes. Untrusted stream entries: 8-byte header (entry marker, role, BE UTF8-name length and byte count), then bounded name+payload; final 5-byte marker only after all archive records and CRC/solid predecessors finished. Host rejects missing/trailing/malformed terminal, enforces sizes/duplicates/extensions, hashes payloads into new ordinal files and checks decoded dimensions/pixels independently. Cold path verifies source and every indexed page hash/pixel; no hidden second source parser. No broad Android permissions or storage access. Lab checks fixture-specific index, not yet a production native authority receipt.

Actual signed APK SHA256 `730f6df3650a8355ce1d6c9c1ddc1ae5736dbb5f662a80d99ecda109a1d17ffb`, 873406 B (lossless compression of original stored synthetic images), disposable cert SHA256 `faf6aa932a30ca3fd697c71fc04116e0d6ebbd80ac8b4e82b42c795e774a4bf8`. Both JNI ABI compiled strict; x86_64 SHA `787030990303a483c95da7ad18bd55cc128fdaa0529a4fb13c42c433766d2ac7`, ARM64 SHA `127a0361c81577de8362cb2439fb9d7a52f8ca6e0b1a61385b091226d1c19ae7`. SDK35 source compilation initially failed because O_DIRECTORY constant not public; corrected O_NOFOLLOW + fstat dir. Host and worker process tested on isolated API35 x86_64 AVD:

| Case | Actual host result | Worker result |
|---|---|---|
| 77,114,319 B RAR4 cancel after first staged page | PASS unpublished=true; worker PID1826 gone | distinct isolated UID99000 killed |
| same RAR4 exact retry | PASS normal high4 rows=110 | UID99001 PID1885 native result0 |
| force-stop host, cold reopen | PASS cold high4 | no parse |
| 77,113,436 B RAR5 | PASS normal high5 rows=110 | UID99003 PID2021 native result0 |
| force-stop host, cold reopen | PASS cold high5 | no parse |
| modified RAR5 solid predecessor CRC | PASS rejected EOFException | UID99005 PID2163 native result1 |
| unsupported synthetic RAR4 solid flag | PASS rejected EOFException | UID99006 PID2215 native result1 |

Host poll times 2.89/4.16s normal and 1.30/0.59s cold, coarse ADB polling including memory sampling, not reader latency. Host PSS samples 18586/17772 KiB during normal, not combined/peak or baseline. No physical device, API26 runtime, arbitrary compressed/solid large corpus, or app integration. Linux shared parser regression 13 positive/15 rejects + actual kill/retry, real pipe test both 110 pages and negative truncated terminal. Cancelled stages not published or deleted; original retained. AVD stopped without clearing lab data. All fixtures remain synthetic/public tests; no ZIP/APK/binaries in Git.

Reproduce using prior `build-android.sh` outputs (now JNI libs too), `python android/stage-fixtures.py` with exact verified Linux report and a fresh asset directory, then `bash android/build-lab.sh SDK_CACHE ASSET_DIR X86_SO ARM64_SO FRESH_OUT`. SDK inputs pinned in build script; same public inputs already in project. `android/run-avd.py` supports fresh own private ADB only; runner mirrors actual PowerShell cases, Python runner source syntax checked but not executed as a runner. No production integration yet: must replace fixture bindings with actual native source admission and durable derived-page records, immutable generation, receipt and secure owner-scoped read leases. Host must bound decode allocation and implement operation timeout/abort+exact recovery; worker cannot authorize publication. G15/G17/G18 remain partial.
