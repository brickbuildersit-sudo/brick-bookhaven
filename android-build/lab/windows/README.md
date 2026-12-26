# Isolated Android laboratory (Windows)

Copy this directory to a NEW, empty laboratory root; do not run it in a production checkout. No official APK is produced or installed; the manifest of the temporary build uses org.brick.bookhaven.lab and a disposable 30-day test signing key. The source manifest and release signing remain untouched. The example creates workspace-only intermediates.

Inputs:
- baseline/ and candidate/ checkouts at the revisions specified in the corresponding evidence report.
- toolchain/ with official Windows Android emulator, platform-tools, build-tools 35 (archive directory android-15), SDK platform 35-ext15, AOSP API35 default x86_64, and jdk-17.0.21.1+2. The report has pinned archive hashes. No drivers, global PATH or system accounts are modified.
- For Full mode, reference-assets/ from the authorized R50.5 APK SHA256 24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a, extracted only under this lab. Reject traversal, embedded books, credentials and unrelated files; never add the directory to Git. Without Full mode, the original synthetic harness exercises the reader and native position bridge, not the whole room.

Examples (PowerShell):
- ./build-lab.ps1 -Source baseline -Version 5050 -Label baseline
- ./build-lab.ps1 -Source candidate -Version 5051 -Label candidate
- ./build-lab.ps1 -Source baseline -Version 5052 -Label baseline-full -Full
- ./build-lab.ps1 -Source candidate -Version 5054 -Label candidate-full -Full

Use a new build label each time, not production version codes; these version numbers are for the isolated package only. Windows aapt2 emitted backslashes in ZIP asset names. The script assembles Android slash-separated assets with jar and checks index.html before signing. The temporary launcher icon is original geometry. The existing release build script is unchanged.

qa-adb.ps1 is a small helper for this specific AVD: private ADB server port 5039 and serial emulator-5580 only; checks qemu before commands. Do not run with a device phone. Put the AVD home and system image under the lab; use the report's emulator parameters. Disable guest Wi-Fi and mobile data, no sign-in. Local docs and screenshots remain outside source. The tests use adb install -r only on org.brick.bookhaven.lab. Do not publish any APK, temporary signing file, screenshots, extracted assets, or credential.
