---
name: bookhaven-mobile-qa
description: Test BookHaven real user journeys in browser and Android, including local import, Drive, reading and updates.
---

# Bookhaven Mobile Qa

Use the original APK only after verifying its source and SHA256. Extract resources into a private temporary directory; overlay only verified candidate code. Use android-build/tests/refactor-room-browser.cjs, r495-import-flow.cjs with generated synthetic fixtures, and refactor-reader-parity.cjs. Compare screenshots at 393x852 with motion controlled. For mobile release, test install/update on emulator and physical device, preserve data and version signature. A synthetic TTS/Drive/install bridge is not Android real. Do not publish private assets, recordings or books.
