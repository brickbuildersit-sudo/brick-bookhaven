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
